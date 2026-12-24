import {type MouseEvent as ReactMouseEvent, createElement} from "react";
import type {Props} from "react-modal";

import {reactModal} from "../helpers/react-modal";
import useLazyModule from "../hooks/useLazyModule";

/**
 * react-modal, loaded when a dialog opens for the first time. If that fails,
 * the dialog asks to be closed, so that the next click can try again.
 */
export default function LazyReactModal(props: Props) {
	const ReactModal = useLazyModule(reactModal, props.isOpen, () =>
		// Handlers may rely on the event that react-modal passes.
		props.onRequestClose?.(
			new MouseEvent("click") as unknown as ReactMouseEvent,
		),
	);

	return ReactModal ? createElement(ReactModal, props) : null;
}
