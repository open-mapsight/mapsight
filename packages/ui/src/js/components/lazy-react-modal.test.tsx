import {StrictMode, useState} from "react";
import type {Props} from "react-modal";

import {act, cleanup, fireEvent, render, screen} from "@testing-library/react";
import {afterEach, beforeEach, expect, it, vi} from "vitest";

const onRequestClose = vi.fn<NonNullable<Props["onRequestClose"]>>();
const onParentClick = vi.fn();

let appRoot: HTMLElement;

/** Two dialogs with their buttons, before react-modal is loaded. */
async function renderDialogs() {
	vi.resetModules();
	const {default: LazyReactModal} = await import("./lazy-react-modal");
	const {configureReactModalAppElement} =
		await import("../react-modal-app-element");
	configureReactModalAppElement(appRoot);

	function Dialog({name}: {name: string}) {
		const [isOpen, setIsOpen] = useState(false);
		return (
			// eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- like a row of a list
			<div onClick={onParentClick}>
				<button type="button" onClick={() => setIsOpen(true)}>
					{name}
				</button>
				<LazyReactModal
					isOpen={isOpen}
					contentLabel={name}
					onRequestClose={(event) => {
						onRequestClose(event);
						setIsOpen(false);
					}}
				/>
			</div>
		);
	}

	render(
		<StrictMode>
			<Dialog name="Layers" />
			<Dialog name="Search" />
			<input aria-label="Filter" />
		</StrictMode>,
		{container: appRoot},
	);
}

function click(name: string) {
	const button = screen.getByRole("button", {name});
	button.focus();
	fireEvent.click(button);
	return button;
}

/** Holds react-modal back until `arrive` is called. */
function holdReactModal() {
	const {promise, resolve} = Promise.withResolvers<void>();
	vi.doMock("react-modal", async (importOriginal) => {
		await promise;
		return importOriginal();
	});
	return () =>
		act(async () => {
			resolve();
			await vi.dynamicImportSettled();
		});
}

beforeEach(() => {
	appRoot = document.createElement("div");
	document.body.append(appRoot);
});

afterEach(() => {
	cleanup();
	appRoot.remove();
	vi.doUnmock("react-modal");
	vi.restoreAllMocks();
	vi.clearAllMocks();
});

it("leaves nothing behind when the first dialog closes in Strict Mode", async () => {
	const arrive = holdReactModal();
	await renderDialogs();
	click("Layers");
	await arrive();
	const dialog = screen.getByRole("dialog", {name: "Layers"});
	expect(appRoot.getAttribute("aria-hidden")).toBe("true");
	expect(document.body.classList).toContain("ReactModal__Body--open");

	fireEvent.keyDown(dialog, {key: "Escape", code: "Escape"});
	expect(screen.queryByRole("dialog")).toBeNull();
	expect(appRoot.hasAttribute("aria-hidden")).toBe(false);
	expect(document.body.classList).not.toContain("ReactModal__Body--open");
});

it("does not open any more after Escape", async () => {
	const arrive = holdReactModal();
	await renderDialogs();
	const button = click("Layers");
	const onKeyDown = vi.fn();
	document.addEventListener("keydown", onKeyDown);
	fireEvent.keyDown(button, {key: "Escape"});
	document.removeEventListener("keydown", onKeyDown);

	// as with an open dialog, nothing else closes with it
	expect(onKeyDown).not.toHaveBeenCalled();
	expect(onRequestClose).toHaveBeenCalledOnce();
	await arrive();
	expect(screen.queryByRole("dialog")).toBeNull();

	click("Layers");
	expect(screen.getByRole("dialog", {name: "Layers"})).toBeTruthy();
});

it("returns the focus to the button if it moved on in the meantime", async () => {
	const arrive = holdReactModal();
	await renderDialogs();
	const button = click("Layers");
	screen.getByLabelText("Filter").focus();
	await arrive();
	const dialog = screen.getByRole("dialog", {name: "Layers"});
	expect(dialog).toBe(document.activeElement);

	fireEvent.keyDown(dialog, {key: "Escape", code: "Escape"});
	expect(document.activeElement).toBe(button);
});

it.each([
	[
		"types elsewhere",
		(input: HTMLElement) => fireEvent.keyDown(input, {key: "a"}),
	],
	[
		"goes on with Tab",
		() =>
			fireEvent.keyDown(screen.getByRole("button", {name: "Layers"}), {
				key: "Tab",
			}),
	],
	["clicks elsewhere", (input: HTMLElement) => fireEvent.pointerDown(input)],
])("does not open late when the visitor %s", async (_name, goOn) => {
	const arrive = holdReactModal();
	await renderDialogs();
	const button = click("Layers");
	// pressing the button again does not mean something else
	fireEvent.pointerDown(button);
	fireEvent.keyDown(button, {key: "Enter"});
	fireEvent.keyDown(button, {key: "Shift"});
	expect(onRequestClose).not.toHaveBeenCalled();

	const input = screen.getByLabelText("Filter");
	goOn(input);
	input.focus();
	expect(onRequestClose).toHaveBeenCalledOnce();
	await arrive();
	expect(screen.queryByRole("dialog")).toBeNull();
	expect(document.activeElement).toBe(input);
});

it("does not open late in Safari, where a button gets no focus", async () => {
	const arrive = holdReactModal();
	await renderDialogs();
	fireEvent.click(screen.getByRole("button", {name: "Layers"}));
	expect(document.activeElement).toBe(document.body);
	fireEvent.pointerDown(screen.getByLabelText("Filter"));
	expect(onRequestClose).toHaveBeenCalledOnce();

	await arrive();
	expect(screen.queryByRole("dialog")).toBeNull();
});

it("tells the host about the close even if the page stops all clicks", async () => {
	holdReactModal();
	await renderDialogs();
	const button = click("Layers");
	const stopClick = vi.fn((event: Event) => event.stopPropagation());
	document.addEventListener("click", stopClick, true);
	fireEvent.keyDown(button, {key: "Escape"});
	document.removeEventListener("click", stopClick, true);
	expect(stopClick).not.toHaveBeenCalled();
	expect(onRequestClose).toHaveBeenCalledOnce();
});

it("leaves the app element of the dialogs of the host alone", async () => {
	const arrive = holdReactModal();
	await renderDialogs();
	const page = document.createElement("div");
	document.body.append(page);
	click("Layers");
	await arrive();
	const {default: ReactModal} = await import("react-modal");
	fireEvent.keyDown(screen.getByRole("dialog"), {
		key: "Escape",
		code: "Escape",
	});

	ReactModal.setAppElement(page);
	click("Layers");
	expect(appRoot.getAttribute("aria-hidden")).toBe("true");
	expect(page.hasAttribute("aria-hidden")).toBe(false);
	fireEvent.keyDown(screen.getByRole("dialog"), {
		key: "Escape",
		code: "Escape",
	});

	const host = render(
		<ReactModal isOpen contentLabel="Host">
			text
		</ReactModal>,
	);
	expect(page.getAttribute("aria-hidden")).toBe("true");
	expect(appRoot.hasAttribute("aria-hidden")).toBe(false);
	host.unmount();
	page.remove();
});

it("opens only the last of two dialogs", async () => {
	const arrive = holdReactModal();
	await renderDialogs();
	click("Layers");
	click("Search");
	await arrive();
	const dialogs = screen.getAllByRole("dialog");
	expect(dialogs.map((dialog) => dialog.ariaLabel)).toEqual(["Search"]);
	expect(onRequestClose).toHaveBeenCalledOnce();
});

it("closes if react-modal cannot be loaded, so that the next click tries again", async () => {
	const log = vi.spyOn(console, "error").mockImplementation(() => {});
	vi.doMock("react-modal", () => {
		throw new TypeError("Failed to fetch");
	});
	await renderDialogs();
	// what handlers of a host may use
	onRequestClose.mockImplementationOnce((event) => {
		event.persist();
		expect(event.isDefaultPrevented()).toBe(false);
		expect(event.currentTarget).toBeInstanceOf(HTMLElement);
	});
	click("Layers");
	await act(() => vi.dynamicImportSettled());
	expect(onRequestClose).toHaveBeenCalledOnce();
	expect(onRequestClose).toHaveReturned();
	expect(log).toHaveBeenCalledOnce();
	// only the click on the button
	expect(onParentClick).toHaveBeenCalledOnce();
	expect(screen.queryByRole("dialog")).toBeNull();

	vi.doUnmock("react-modal");
	click("Layers");
	await act(() => vi.dynamicImportSettled());
	expect(screen.getByRole("dialog", {name: "Layers"})).toBeTruthy();
});
