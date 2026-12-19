import {StrictMode, useState} from "react";
import {FocusScope} from "react-aria";

import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import {afterEach, describe, expect, it} from "vitest";

import {configureReactModalAppElement} from "../../react-modal-app-element";
import Modal from "../modal";
import FilterToggleControl from "./FilterToggleControl";

afterEach(cleanup);

function renderControl(
	children = <button type="button">panel content</button>,
) {
	return render(
		<div>
			<button type="button">outside</button>
			<FilterToggleControl
				buttonClassName="closed"
				buttonActiveClassName="open"
				title="Filter by tags …"
			>
				{children}
			</FilterToggleControl>
		</div>,
	);
}

describe("FilterToggleControl", () => {
	it("names the trigger after its purpose, links aria-controls, and reports expansion", () => {
		renderControl();

		const trigger = screen.getByRole("button", {name: "Filter by tags …"});
		expect(trigger.getAttribute("aria-expanded")).toBe("false");
		expect(trigger.getAttribute("aria-haspopup")).toBe("dialog");
		expect(trigger.getAttribute("aria-controls")).toBeNull();

		fireEvent.click(trigger);

		const dialog = screen.getByRole("dialog", {name: "Filter by tags …"});
		expect(trigger.getAttribute("aria-expanded")).toBe("true");
		expect(trigger.getAttribute("aria-controls")).toBe(dialog.id);
		expect(
			screen.getByRole("button", {name: "panel content"}),
		).toBeTruthy();
	});

	it("toggles open -> closed -> open cleanly when clicking the trigger", () => {
		renderControl();

		const trigger = screen.getByRole("button", {name: "Filter by tags …"});

		const press = (element: HTMLElement) => {
			fireEvent.pointerDown(element);
			fireEvent.pointerUp(element);
			fireEvent.click(element);
		};

		press(trigger);
		expect(trigger.getAttribute("aria-expanded")).toBe("true");
		expect(
			screen.getByRole("dialog", {name: "Filter by tags …"}),
		).toBeTruthy();

		press(trigger);
		expect(trigger.getAttribute("aria-expanded")).toBe("false");
		expect(screen.queryByRole("dialog")).toBeNull();

		press(trigger);
		expect(trigger.getAttribute("aria-expanded")).toBe("true");
		expect(
			screen.getByRole("dialog", {name: "Filter by tags …"}),
		).toBeTruthy();
	});

	it("auto-focuses panel content, contains Tab, and restores focus on Escape", async () => {
		renderControl(
			<>
				<button type="button">first</button>
				<button type="button">last</button>
			</>,
		);

		const trigger = screen.getByRole("button", {name: "Filter by tags …"});
		trigger.focus();
		fireEvent.click(trigger);

		const first = screen.getByRole("button", {name: "first"});
		const last = screen.getByRole("button", {name: "last"});
		await waitFor(() => {
			expect(document.activeElement).toBe(first);
		});

		last.focus();
		fireEvent.keyDown(document, {key: "Tab"});
		expect(document.activeElement).toBe(first);

		fireEvent.keyDown(document, {key: "Tab", shiftKey: true});
		expect(document.activeElement).toBe(last);

		fireEvent.keyDown(first, {key: "Escape"});
		expect(screen.queryByRole("dialog")).toBeNull();
		await waitFor(() => {
			expect(document.activeElement).toBe(trigger);
		});
	});

	it("dismisses on outside pointerDown and falls back to focusing empty panels", async () => {
		renderControl(<span>empty panel</span>);

		const trigger = screen.getByRole("button", {name: "Filter by tags …"});
		trigger.focus();
		fireEvent.click(trigger);

		const dialog = screen.getByRole("dialog", {name: "Filter by tags …"});
		await waitFor(() => {
			expect(document.activeElement).toBe(dialog);
		});

		fireEvent.pointerDown(screen.getByRole("button", {name: "outside"}));
		expect(screen.queryByRole("dialog")).toBeNull();
		expect(trigger.getAttribute("aria-expanded")).toBe("false");
	});

	it("ignores Escape originating inside a nested dialog", () => {
		renderControl(
			<dialog open>
				<button type="button">nested action</button>
			</dialog>,
		);

		fireEvent.click(screen.getByRole("button", {name: "Filter by tags …"}));
		fireEvent.keyDown(screen.getByRole("button", {name: "nested action"}), {
			key: "Escape",
		});

		expect(
			screen.getByRole("dialog", {name: "Filter by tags …"}),
		).toBeTruthy();
	});

	it("pauses containment synchronously on the first focus attempt into a newly inserted dialog", () => {
		renderControl(<button type="button">panel action</button>);

		fireEvent.click(screen.getByRole("button", {name: "Filter by tags …"}));
		const nested = document.createElement("dialog");
		nested.setAttribute("open", "");
		const nestedButton = document.createElement("button");
		nestedButton.type = "button";
		nestedButton.textContent = "nested modal action";
		nested.append(nestedButton);
		document.body.append(nested);

		try {
			nestedButton.focus();
			expect(document.activeElement).toBe(nestedButton);

			fireEvent.pointerDown(nestedButton);
			expect(
				screen.getByRole("dialog", {name: "Filter by tags …"}),
			).toBeTruthy();
		} finally {
			nested.remove();
		}
	});

	it("keeps initial focus inside a nested ReactModal without retries", () => {
		function PanelWithModal() {
			const [open, setOpen] = useState(false);
			return (
				<>
					<button type="button" onClick={() => setOpen(true)}>
						open nested modal
					</button>
					<Modal
						isOpen={open}
						contentLabel="nested"
						headline="nested"
						onRequestClose={() => setOpen(false)}
					>
						<button type="button">inside modal</button>
					</Modal>
				</>
			);
		}

		const {container} = renderControl(<PanelWithModal />);
		configureReactModalAppElement(container);

		fireEvent.click(screen.getByRole("button", {name: "Filter by tags …"}));
		const opener = screen.getByRole("button", {name: "open nested modal"});
		opener.focus();
		fireEvent.click(opener);

		const modalContent = document.querySelector(".ReactModal__Content");
		expect(modalContent).toBeTruthy();
		expect(modalContent?.contains(document.activeElement)).toBe(true);

		const modalButton = screen.getByRole("button", {name: "inside modal"});
		modalButton.focus();
		expect(document.activeElement).toBe(modalButton);

		fireEvent.pointerDown(modalButton);
		expect(
			screen.getByRole("dialog", {
				name: "Filter by tags …",
				hidden: true,
			}),
		).toBeTruthy();

		fireEvent.keyDown(modalContent as HTMLElement, {
			key: "Escape",
			code: "Escape",
		});
		expect(document.querySelector(".ReactModal__Content")).toBeNull();
		expect(
			screen.getByRole("dialog", {name: "Filter by tags …"}),
		).toBeTruthy();
	});

	it("does not hijack boundary Tab or Shift+Tab inside an open inline native dialog", () => {
		renderControl(
			<>
				<button type="button">panel action</button>
				<dialog open>
					<button type="button">inline first</button>
					<button type="button">inline last</button>
				</dialog>
			</>,
		);

		const trigger = screen.getByRole("button", {name: "Filter by tags …"});
		trigger.focus();
		fireEvent.click(trigger);

		const inlineFirst = screen.getByRole("button", {name: "inline first"});
		const inlineLast = screen.getByRole("button", {name: "inline last"});

		inlineLast.focus();
		const forwardTab = new KeyboardEvent("keydown", {
			key: "Tab",
			bubbles: true,
			cancelable: true,
		});
		inlineLast.dispatchEvent(forwardTab);
		expect(forwardTab.defaultPrevented).toBe(false);
		expect(document.activeElement).toBe(inlineLast);

		inlineFirst.focus();
		const backwardTab = new KeyboardEvent("keydown", {
			key: "Tab",
			shiftKey: true,
			bubbles: true,
			cancelable: true,
		});
		inlineFirst.dispatchEvent(backwardTab);
		expect(backwardTab.defaultPrevented).toBe(false);
		expect(document.activeElement).toBe(inlineFirst);
	});

	it("still wraps Tab and Shift+Tab across a non-containing nested FocusScope while yielding to a containing FocusScope", () => {
		renderControl(
			<>
				<FocusScope>
					<button type="button">first scoped</button>
					<button type="button">last scoped</button>
				</FocusScope>
			</>,
		);

		const trigger = screen.getByRole("button", {name: "Filter by tags …"});
		trigger.focus();
		fireEvent.click(trigger);

		const first = screen.getByRole("button", {name: "first scoped"});
		const last = screen.getByRole("button", {name: "last scoped"});

		last.focus();
		fireEvent.keyDown(last, {key: "Tab"});
		expect(document.activeElement).toBe(first);

		fireEvent.keyDown(first, {key: "Tab", shiftKey: true});
		expect(document.activeElement).toBe(last);

		cleanup();

		renderControl(
			<>
				<button type="button">outer panel button</button>
				<FocusScope contain>
					<button type="button">inner contained first</button>
					<button type="button">inner contained last</button>
				</FocusScope>
			</>,
		);

		const trigger2 = screen.getByRole("button", {name: "Filter by tags …"});
		trigger2.focus();
		fireEvent.click(trigger2);

		const innerFirst = screen.getByRole("button", {
			name: "inner contained first",
		});
		const innerLast = screen.getByRole("button", {
			name: "inner contained last",
		});

		innerLast.focus();
		fireEvent.keyDown(innerLast, {key: "Tab"});
		expect(document.activeElement).toBe(innerFirst);
	});

	it("preserves initial focus inside the panel and restores opener focus on Escape under React StrictMode", async () => {
		render(
			<StrictMode>
				<div>
					<button type="button">outside</button>
					<FilterToggleControl
						buttonClassName="closed"
						buttonActiveClassName="open"
						title="Filter by tags …"
					>
						<button type="button">first strict action</button>
						<button type="button">last strict action</button>
					</FilterToggleControl>
				</div>
			</StrictMode>,
		);

		const trigger = screen.getByRole("button", {name: "Filter by tags …"});
		trigger.focus();
		fireEvent.keyDown(trigger, {key: "Enter"});
		fireEvent.keyUp(trigger, {key: "Enter"});

		const first = screen.getByRole("button", {name: "first strict action"});
		await waitFor(() => {
			expect(document.activeElement).toBe(first);
		});

		fireEvent.keyDown(first, {key: "Escape"});
		expect(screen.queryByRole("dialog")).toBeNull();
		await waitFor(() => {
			expect(document.activeElement).toBe(trigger);
		});
	});
});
