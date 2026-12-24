import {createElement, useCallback, useEffect, useRef, useState} from "react";
import type {Props} from "react-modal";

import {reactModal} from "../helpers/react-modal";
import useLazyModule from "../hooks/useLazyModule";

/** Closes the dialog that waits for react-modal. */
let closeWaitingDialog: (() => void) | undefined;

/**
 * react-modal, loaded when a dialog opens for the first time.
 *
 * Until it is there, Escape closes the dialog, and so does another dialog that
 * opens. If it cannot be loaded, the dialog asks to be closed as well, so that
 * the next click can try again.
 */
export default function LazyReactModal(props: Props) {
	const {isOpen, shouldCloseOnEsc = true} = props;
	const openerRef = useRef<Element | null>(null);
	const [isMounted, setIsMounted] = useState(false);

	// `onRequestClose` gets an event of React, as it does from react-modal. The
	// click does not bubble, so that no parent takes it for one of its own.
	const closerRef = useRef<HTMLSpanElement>(null);
	const requestClose = useCallback(() => {
		closerRef.current?.dispatchEvent(new MouseEvent("click"));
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
		if (!isWaiting || !shouldCloseOnEsc) {
			return;
		}
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key === "Escape") {
				event.stopPropagation();
				requestClose();
			}
		};
		window.addEventListener("keydown", onKeyDown, true);
		return () => window.removeEventListener("keydown", onKeyDown, true);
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
			<span
				ref={closerRef}
				hidden
				onClickCapture={(event) => props.onRequestClose?.(event)}
			/>
		) : null;
	}
	return createElement(ReactModal, {...props, isOpen: isOpen && isMounted});
}
