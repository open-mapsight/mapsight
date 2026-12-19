import type React from "react";
import {useCallback, useId} from "react";
import ReactModal from "react-modal";

import Icon from "./Icon.tsx";
import VisuallyHidden from "./VisuallyHidden.tsx";

export type ModalProps = {
	children?: React.ReactNode;
	title: string;
	setIsOpen: (isOpen: boolean) => void;
	onRequestClose?: (event: React.MouseEvent | React.KeyboardEvent) => void;
} & Omit<ReactModal.Props, "onRequestClose">;

function Modal({
	children,
	title,
	setIsOpen,
	aria,
	contentLabel,
	onRequestClose,
	role = "dialog",
	shouldCloseOnEsc = true,
	shouldCloseOnOverlayClick = true,
	shouldFocusAfterRender = true,
	shouldReturnFocusAfterClose = true,
	...attributes
}: ModalProps) {
	const titleId = useId();
	const close = useCallback(() => {
		setIsOpen(false);
	}, [setIsOpen]);

	const handleRequestClose = useCallback(
		(event: React.MouseEvent | React.KeyboardEvent) => {
			onRequestClose?.(event);
			setIsOpen(false);
		},
		[onRequestClose, setIsOpen],
	);

	return (
		<ReactModal
			role={role}
			contentLabel={contentLabel ?? title}
			aria={{labelledby: titleId, modal: true, ...aria}}
			onRequestClose={handleRequestClose}
			shouldCloseOnEsc={shouldCloseOnEsc}
			shouldCloseOnOverlayClick={shouldCloseOnOverlayClick}
			shouldFocusAfterRender={shouldFocusAfterRender}
			shouldReturnFocusAfterClose={shouldReturnFocusAfterClose}
			className="ms3-vector-editor-modal"
			overlayClassName="ms3-vector-editor-modal-overlay"
			{...attributes}
		>
			<section aria-labelledby={titleId}>
				<header className="ms3-vector-editor-modal__header">
					<h2 id={titleId} className="ms3-vector-editor-modal__title">
						{title}
					</h2>

					<button
						type="button"
						className="ms3-vector-editor-modal__close-button"
						onClick={close}
					>
						<Icon name="icon-close" />
						<VisuallyHidden>Fenster schließen</VisuallyHidden>
					</button>
				</header>

				<div className="ms3-vector-editor-modal__content">
					{children}
				</div>
			</section>
		</ReactModal>
	);
}

export default Modal;
