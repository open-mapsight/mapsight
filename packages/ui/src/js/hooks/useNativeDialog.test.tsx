import {StrictMode} from "react";

import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import {afterEach, beforeAll, describe, expect, it, vi} from "vitest";

import useNativeDialog from "./useNativeDialog";

/** First tabbable control — native `showModal()` focuses this. */
const FIRST_TABBABLE = "button, [href], input, select, textarea, [tabindex]";

/** jsdom does not implement `<dialog>` modal methods. */
function polyfillDialog(): void {
	const proto = HTMLDialogElement.prototype;
	if (typeof proto.showModal === "function") {
		return;
	}

	Object.defineProperty(proto, "open", {
		configurable: true,
		get(this: HTMLDialogElement) {
			return this.hasAttribute("open");
		},
		set(this: HTMLDialogElement, value: boolean) {
			if (value) {
				this.setAttribute("open", "");
			} else {
				this.removeAttribute("open");
			}
		},
	});

	proto.showModal = function showModal(this: HTMLDialogElement) {
		this.open = true;
		this.querySelector<HTMLElement>(FIRST_TABBABLE)?.focus();
	};
	proto.close = function close(this: HTMLDialogElement) {
		this.open = false;
		this.dispatchEvent(new Event("close"));
	};
}

function DialogHarness({
	isOpen,
	onClose,
	dismissOnBackdrop,
	withAutofocus,
}: {
	isOpen: boolean;
	onClose: () => void;
	dismissOnBackdrop?: boolean;
	withAutofocus?: boolean;
}) {
	const {dialogRef, dialogProps} = useNativeDialog({
		isOpen,
		onClose,
		dismissOnBackdrop,
	});

	return (
		<dialog ref={dialogRef} {...dialogProps} data-testid="dlg">
			<button type="button">inside</button>
			{withAutofocus ? (
				<input
					type="search"
					aria-label="search query"
					{...{autofocus: ""}}
				/>
			) : null}
		</dialog>
	);
}

describe("useNativeDialog", () => {
	beforeAll(() => {
		polyfillDialog();
	});

	afterEach(() => {
		cleanup();
		vi.clearAllMocks();
		vi.restoreAllMocks();
	});

	it("opens and closes the dialog when isOpen changes", () => {
		const onClose = vi.fn();
		const {rerender} = render(
			<DialogHarness isOpen={false} onClose={onClose} />,
		);

		expect(screen.getByTestId("dlg").hasAttribute("open")).toBe(false);

		rerender(<DialogHarness isOpen={true} onClose={onClose} />);
		expect(screen.getByTestId("dlg").hasAttribute("open")).toBe(true);

		rerender(<DialogHarness isOpen={false} onClose={onClose} />);
		expect(screen.getByTestId("dlg").hasAttribute("open")).toBe(false);
		expect(onClose).not.toHaveBeenCalled();
	});

	it("calls onClose once when the dialog closes while still open", () => {
		const onClose = vi.fn();
		render(<DialogHarness isOpen={true} onClose={onClose} />);

		act(() => {
			screen.getByTestId("dlg").dispatchEvent(new Event("close"));
		});

		expect(onClose).toHaveBeenCalledTimes(1);
	});

	it("calls onClose on cancel and prevents the default close", () => {
		const onClose = vi.fn();
		render(<DialogHarness isOpen={true} onClose={onClose} />);

		const dialog = screen.getByTestId("dlg");
		const cancelEvent = new Event("cancel", {
			bubbles: true,
			cancelable: true,
		});

		act(() => {
			dialog.dispatchEvent(cancelEvent);
		});

		expect(cancelEvent.defaultPrevented).toBe(true);
		expect(onClose).toHaveBeenCalledTimes(1);
	});

	it("calls onClose when the backdrop (dialog element) is clicked", () => {
		const onClose = vi.fn();
		render(<DialogHarness isOpen={true} onClose={onClose} />);

		fireEvent.click(screen.getByTestId("dlg"));
		expect(onClose).toHaveBeenCalledTimes(1);

		onClose.mockClear();
		fireEvent.click(screen.getByRole("button", {name: "inside"}));
		expect(onClose).not.toHaveBeenCalled();
	});

	it("focuses an autofocus descendant after showModal", async () => {
		const onClose = vi.fn();
		render(
			<StrictMode>
				<DialogHarness isOpen={true} onClose={onClose} withAutofocus />
			</StrictMode>,
		);

		await waitFor(() => {
			expect(document.activeElement).toBe(
				screen.getByRole("searchbox", {name: "search query"}),
			);
		});
	});

	it("hides autofocus from showModal and focuses that field without scrolling", () => {
		// Browsers focus an `[autofocus]` descendant in showModal(), and WebKit
		// scrolls the page to reveal it.
		const proto = HTMLDialogElement.prototype;
		const showModal = proto.showModal;
		const autofocusSeen: (Element | null)[] = [];
		vi.spyOn(proto, "showModal").mockImplementation(function (
			this: HTMLDialogElement,
		) {
			autofocusSeen.push(this.querySelector("[autofocus]"));
			showModal.call(this);
		});
		const focus = HTMLElement.prototype.focus;
		const focusCalls: [HTMLElement, FocusOptions | undefined][] = [];
		vi.spyOn(HTMLElement.prototype, "focus").mockImplementation(function (
			this: HTMLElement,
			options?: FocusOptions,
		) {
			focusCalls.push([this, options]);
			focus.call(this, options);
		});

		render(<DialogHarness isOpen={true} onClose={vi.fn()} withAutofocus />);

		const field = screen.getByRole("searchbox", {name: "search query"});
		expect(autofocusSeen).toEqual([null]);
		expect(field.hasAttribute("autofocus")).toBe(true);
		// Same task as showModal(), not a frame later: iOS only opens the
		// keyboard while the user's tap is still being handled.
		expect(document.activeElement).toBe(field);
		expect(focusCalls.filter(([element]) => element === field)).toEqual([
			[field, {preventScroll: true}],
		]);
	});

	it("does not dismiss on backdrop when dismissOnBackdrop is false", () => {
		const onClose = vi.fn();
		render(
			<DialogHarness
				isOpen={true}
				onClose={onClose}
				dismissOnBackdrop={false}
			/>,
		);

		fireEvent.click(screen.getByTestId("dlg"));
		expect(onClose).not.toHaveBeenCalled();
	});
});
