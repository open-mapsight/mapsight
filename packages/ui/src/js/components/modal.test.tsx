import {useState} from "react";

import {cleanup, fireEvent, render, screen} from "@testing-library/react";
import {afterEach, describe, expect, it, vi} from "vitest";

import {reactModal} from "../helpers/react-modal";
import {configureReactModalAppElement} from "../react-modal-app-element";
import Modal from "./modal";

function ModalHarness() {
	const [isOpen, setIsOpen] = useState(false);

	return (
		<>
			<button type="button" onClick={() => setIsOpen(true)}>
				open
			</button>
			<Modal
				ariaHideApp={false}
				closeLabel="close"
				headline="Legend"
				isOpen={isOpen}
				onRequestClose={() => setIsOpen(false)}
			>
				content
			</Modal>
		</>
	);
}

afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
});

describe("Modal", () => {
	it("loads react-modal when it opens and hides the app element set before", async () => {
		const appRoot = document.createElement("div");
		appRoot.id = "app-root";
		document.body.append(appRoot);
		configureReactModalAppElement("#app-root");
		const dialog = (isOpen: boolean) => (
			<Modal headline="Legend" isOpen={isOpen}>
				content
			</Modal>
		);

		const {rerender, unmount} = render(dialog(false));
		await Promise.resolve();
		expect(reactModal.get()).toBeUndefined();

		rerender(dialog(true));
		await screen.findByRole("dialog");
		expect(appRoot.getAttribute("aria-hidden")).toBe("true");

		unmount();
		expect(appRoot.hasAttribute("aria-hidden")).toBe(false);
		appRoot.remove();
	});

	it("reports an app element that does not exist", () => {
		expect(() => configureReactModalAppElement("#typo")).toThrow("#typo");
	});

	it("closes again if react-modal cannot be loaded, so that the next click tries again", async () => {
		const load = vi
			.spyOn(reactModal, "load")
			.mockResolvedValueOnce(undefined);
		const get = vi.spyOn(reactModal, "get").mockReturnValue(undefined);
		const onRequestClose = vi.fn();
		const dialog = (isOpen: boolean) => (
			<Modal
				ariaHideApp={false}
				headline="Legend"
				isOpen={isOpen}
				onRequestClose={onRequestClose}
			>
				content
			</Modal>
		);

		const {rerender} = render(dialog(true));
		await vi.waitFor(() => expect(onRequestClose).toHaveBeenCalledOnce());
		expect(onRequestClose).toHaveBeenCalledWith(expect.any(Event));
		expect(screen.queryByRole("dialog")).toBeNull();

		rerender(dialog(false));
		get.mockRestore();
		rerender(dialog(true));
		await screen.findByRole("dialog");
		expect(load).toHaveBeenCalledTimes(2);
		expect(onRequestClose).toHaveBeenCalledOnce();
	});

	it("returns focus to its opener without scrolling the page", async () => {
		render(<ModalHarness />);
		const opener = screen.getByRole("button", {name: "open"});
		opener.focus();
		fireEvent.click(opener);
		expect(await screen.findByRole("dialog")).toBe(document.activeElement);

		const focus = vi.spyOn(opener, "focus");
		fireEvent.click(screen.getByRole("button", {name: "close"}));

		expect(screen.queryByRole("dialog")).toBeNull();
		expect(document.activeElement).toBe(opener);
		expect(focus.mock.calls).toEqual([[{preventScroll: true}]]);
	});
});
