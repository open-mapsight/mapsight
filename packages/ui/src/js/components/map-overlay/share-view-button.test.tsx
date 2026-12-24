import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	within,
} from "@testing-library/react";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {announceStatus} from "../../helpers/announce-status";
import ShareViewButton, {type ShareViewButtonProps} from "./share-view-button";

vi.mock("../../helpers/announce-status", () => ({announceStatus: vi.fn()}));

const stubNavigator = (stub: object) =>
	vi.stubGlobal("navigator", {...window.navigator, ...stub});

const clickShare = () =>
	fireEvent.click(screen.getByRole("button", {name: "Diese Ansicht teilen"}));

describe("ShareViewButton", () => {
	beforeEach(() => {
		// jsdom has no modal dialogs.
		HTMLDialogElement.prototype.showModal ??= function (
			this: HTMLDialogElement,
		) {
			this.setAttribute("open", "");
		};
		history.replaceState(null, "", "/page#tags=type:fast");
		document.title = "Places";
	});

	afterEach(() => {
		cleanup();
		vi.clearAllMocks();
		vi.unstubAllGlobals();
	});

	it("copies the address the page has when the button is pressed", async () => {
		const writeText = vi.fn().mockResolvedValue(undefined);
		stubNavigator({share: undefined, clipboard: {writeText}});
		render(<ShareViewButton />);

		history.replaceState(null, "", "/page#tags=type:slow");
		clickShare();
		const link = await screen.findByRole("link");
		expect(link.textContent).toBe(location.href);
		expect(link.getAttribute("href")).toMatch(/#tags=type:slow$/);

		fireEvent.click(screen.getByRole("button", {name: "Link kopieren"}));
		await screen.findByRole("button", {name: "Kopiert"});
		expect(writeText).toHaveBeenCalledWith(location.href);
		expect(announceStatus).toHaveBeenCalledWith("Link kopiert");
	});

	it("prefers the share menu of the device", async () => {
		const share = vi.fn().mockResolvedValue(undefined);
		stubNavigator({share});
		render(<ShareViewButton getUrl={() => "https://example.org/map"} />);
		clickShare();
		await vi.waitFor(() =>
			expect(share).toHaveBeenCalledWith({
				title: "Places",
				url: "https://example.org/map",
			}),
		);
		expect(screen.queryByRole("dialog")).toBeNull();
	});

	it("does nothing if the visitor closes the share menu", async () => {
		const share = vi
			.fn()
			.mockRejectedValue(new DOMException("", "AbortError"));
		stubNavigator({share});
		render(<ShareViewButton />);
		clickShare();
		await act(async () => {
			await vi.waitFor(() => expect(share).toHaveBeenCalled());
		});
		expect(screen.queryByRole("dialog")).toBeNull();
	});

	it("opens the dialog if the share menu fails", async () => {
		stubNavigator({
			share: vi
				.fn()
				.mockRejectedValue(new DOMException("", "NotAllowedError")),
		});
		render(<ShareViewButton />);
		clickShare();
		expect((await screen.findByRole("link")).textContent).toBe(
			location.href,
		);
	});

	it.each([
		[
			"fails",
			{writeText: vi.fn().mockRejectedValue(new Error("not allowed"))},
		],
		["is missing", undefined],
	])("says in the dialog if the clipboard %s", async (_name, clipboard) => {
		stubNavigator({share: undefined, clipboard});
		render(<ShareViewButton />);
		clickShare();
		fireEvent.click(
			await screen.findByRole("button", {name: "Link kopieren"}),
		);
		const message =
			"Kopieren fehlgeschlagen. Bitte kopieren Sie den Text manuell.";
		const dialog = screen.getByRole("dialog");
		expect(await within(dialog).findByText(message)).toBeTruthy();
		expect(announceStatus).toHaveBeenCalledExactlyOnceWith(message);
		expect(within(dialog).queryByText("Kopiert")).toBeNull();
	});

	it("only uses the label a style option can hide for the look of a map button", () => {
		const labels = (props: ShareViewButtonProps) => {
			const {container} = render(<ShareViewButton {...props} />);
			const found = container.querySelectorAll(
				"button .ms3-map-overlay__button__label",
			);
			cleanup();
			return found.length;
		};
		expect(labels({})).toBe(1);
		expect(labels({className: "my-button"})).toBe(0);
	});
});
