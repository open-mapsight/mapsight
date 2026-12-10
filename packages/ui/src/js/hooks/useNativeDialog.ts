import {
	type DialogHTMLAttributes,
	type MouseEvent as ReactMouseEvent,
	type RefObject,
	useCallback,
	useEffect,
	useRef,
} from "react";

export type UseNativeDialogOptions = {
	/** Controlled open state — synced to `HTMLDialogElement.showModal()` / `close()`. */
	isOpen: boolean;
	/** Called on Escape (`cancel`) and, when enabled, backdrop click. */
	onClose: () => void;
	/**
	 * When true (default), clicking the dialog backdrop (the `<dialog>` element
	 * itself, not its children) calls `onClose`. Keyboard equivalent is Escape.
	 */
	dismissOnBackdrop?: boolean;
};

export type UseNativeDialogResult = {
	dialogRef: RefObject<HTMLDialogElement | null>;
	/** Spread onto `<dialog>` — includes cancel / close / optional backdrop handlers. */
	dialogProps: Pick<
		DialogHTMLAttributes<HTMLDialogElement>,
		"onCancel" | "onClose" | "onClick"
	>;
};

function findAutofocusElement(root: ParentNode): HTMLElement | null {
	const marked = root.querySelector<HTMLElement>("[autofocus]");
	if (marked) {
		return marked;
	}

	for (const candidate of root.querySelectorAll<HTMLElement>(
		"input, textarea, select, button, [tabindex]",
	)) {
		if ((candidate as HTMLInputElement).autofocus) {
			return candidate;
		}
	}

	return null;
}

/**
 * `showModal()` focuses an `[autofocus]` descendant itself, and WebKit then
 * scrolls the page to reveal it. On iOS the dialog is drawn shifted while the
 * on-screen keyboard comes in. Hide the attribute during `showModal()` and
 * focus the element right after, without scrolling. The focus stays in the
 * same task, so iOS still opens the keyboard for the user's tap.
 */
function showModalWithoutScroll(dialog: HTMLDialogElement): void {
	const target = dialog.querySelector<HTMLElement>("[autofocus]");
	target?.removeAttribute("autofocus");
	try {
		dialog.showModal();
	} finally {
		target?.setAttribute("autofocus", "");
	}
	target?.focus({preventScroll: true});
}

/**
 * Controlled native `<dialog>` via `showModal()` / `close()`.
 *
 * Prefer this over wrapping drawers in react-aria modal overlays: the platform
 * dialog already provides focus trapping, backdrop inertness, and Escape.
 *
 * APG Dialog (Modal): https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/
 */
export default function useNativeDialog({
	isOpen,
	onClose,
	dismissOnBackdrop = true,
}: UseNativeDialogOptions): UseNativeDialogResult {
	const dialogRef = useRef<HTMLDialogElement>(null);

	useEffect(() => {
		const dialog = dialogRef.current;
		if (!dialog) {
			return;
		}

		if (isOpen) {
			if (!dialog.open) {
				showModalWithoutScroll(dialog);
			}
			// Native showModal() focuses the first tabbable (often Close). Prefer
			// an `autofocus` descendant — React may set the property, not the
			// content attribute, so check both. Wait a frame so a parent
			// overlay-chrome trap can pause on `dialog[open]` first. Schedule
			// whenever open so StrictMode's setup→cleanup→setup replay still
			// restores focus after the first frame is cancelled.
			const frame = window.requestAnimationFrame(() => {
				findAutofocusElement(dialog)?.focus({preventScroll: true});
			});
			return () => window.cancelAnimationFrame(frame);
		}

		if (dialog.open) {
			dialog.close();
		}
	}, [isOpen]);

	const onCancel = useCallback<
		NonNullable<DialogHTMLAttributes<HTMLDialogElement>["onCancel"]>
	>(
		(event) => {
			// Keep open state controlled by the host (`isOpen` → effect → close()).
			event.preventDefault();
			onClose();
		},
		[onClose],
	);

	const onClick = useCallback(
		(event: ReactMouseEvent<HTMLDialogElement>) => {
			if (!dismissOnBackdrop) {
				return;
			}
			if (event.target === dialogRef.current) {
				onClose();
			}
		},
		[dismissOnBackdrop, onClose],
	);

	const onNativeClose = useCallback(() => {
		// Host-driven close (`isOpen` → effect → `dialog.close()`) also fires
		// the native `close` event. Ignore that echo; still notify for
		// user-initiated closes (e.g. `<form method="dialog">`).
		if (!isOpen) {
			return;
		}
		onClose();
	}, [isOpen, onClose]);

	// Backdrop `onClick` is pointer-only; Escape uses `onCancel`. jsx-a11y may
	// flag the spread site — that is expected for native <dialog> dismiss.
	// https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/
	return {
		dialogRef,
		dialogProps: {
			onCancel,
			onClose: onNativeClose,
			...(dismissOnBackdrop ? {onClick} : {}),
		},
	};
}
