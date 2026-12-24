import {cleanup, fireEvent, render, screen} from "@testing-library/react";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {announceStatus} from "../../helpers/announce-status";
import ShareViewButton from "./share-view-button";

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
});
