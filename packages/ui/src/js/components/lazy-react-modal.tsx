import {createElement, useCallback, useEffect, useRef, useState} from "react";
import type {MouseEvent as ReactMouseEvent} from "react";
import type {Props} from "react-modal";

import {MODIFIER_KEYS} from "../helpers/modifier-keys";
import {getReactModalAppElement, reactModal} from "../helpers/react-modal";
import useLazyModule from "../hooks/useLazyModule";

/** Closes the dialog that waits for react-modal. */
let closeWaitingDialog: (() => void) | undefined;

/**
 * react-modal, loaded when a dialog opens for the first time.
 *
 * Until it is there, Escape closes the dialog, and so does everything else that
 * the visitor does away from the button, such as typing or a click. If it
 * cannot be loaded, the dialog asks to be closed as well, so that the next
 * click can try again.
 */
export default function LazyReactModal(props: Props) {
	const {isOpen, shouldCloseOnEsc = true} = props;
	const openerRef = useRef<Element | null>(null);
	const [isMounted, setIsMounted] = useState(false);

	// `onRequestClose` gets an event of React, as it does from react-modal. It is
	// one that no host listens to, so that nobody takes it for a real click.
	const closerRef = useRef<HTMLDialogElement>(null);
	const requestClose = useCallback(() => {
		closerRef.current?.dispatchEvent(new Event("cancel"));
	}, []);

	const ReactModal = useLazyModule(reactModal, isOpen, requestClose);
	const isWaiting = isOpen && !ReactModal;

	useEffect(() => {
		if (!isWaiting) {
			return;
		}
		openerRef.current = document.activeElement;
		closeWaitingDialog?.();
		closeWaitingDialog = requestClose;
		return () => {
			if (closeWaitingDialog === requestClose) {
				closeWaitingDialog = undefined;
			}
		};
	}, [isWaiting, requestClose]);

	useEffect(() => {
		if (!isWaiting) {
			return;
		}
		// Safari does not focus a button that is clicked.
		const opener =
			openerRef.current === document.body ? null : openerRef.current;
		const isAtOpener = ({target}: Event) =>
			target instanceof Node && !!opener?.contains(target);
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key === "Escape") {
				if (shouldCloseOnEsc) {
					event.stopPropagation();
					requestClose();
				}
			} else if (
				!MODIFIER_KEYS.includes(event.key) &&
				!(["Enter", " "].includes(event.key) && isAtOpener(event))
			) {
				requestClose();
			}
		};
		const onPointerDown = (event: PointerEvent) => {
			if (!isAtOpener(event)) {
				requestClose();
			}
		};
		window.addEventListener("keydown", onKeyDown, true);
		window.addEventListener("pointerdown", onPointerDown, true);
		return () => {
			window.removeEventListener("keydown", onKeyDown, true);
			window.removeEventListener("pointerdown", onPointerDown, true);
		};
	}, [isWaiting, requestClose, shouldCloseOnEsc]);

	// react-modal has to be there before it opens. It does not clean up after a
	// dialog that was open from the start in React's Strict Mode.
	useEffect(() => {
		if (!ReactModal || isMounted) {
			return;
		}
		if (isOpen && openerRef.current instanceof HTMLElement) {
			// react-modal returns the focus to where it is now.
			openerRef.current.focus({preventScroll: true});
		}
		setIsMounted(true);
	}, [ReactModal, isMounted, isOpen]);

	if (!ReactModal) {
		return isOpen ? (
			<dialog
				ref={closerRef}
				onCancel={(event) =>
					props.onRequestClose?.(event as unknown as ReactMouseEvent)
				}
			/>
		) : null;
	}
	return createElement(ReactModal, {
		...props,
		appElement: props.appElement ?? getReactModalAppElement(),
		isOpen: isOpen && isMounted,
	});
}
