import type {KeyboardEvent, ReactNode, RefObject} from "react";
import {memo, useCallback, useId, useRef, useState} from "react";
import {mergeProps, usePress} from "react-aria";

import {useTranslate} from "@mapsight/ui-headless/runtime/react";

import {isNestedPlatformModalOpen} from "../../helpers/nested-platform-modal";
import useFocusScopeTarget from "../../hooks/useFocusScopeTarget";
import useOverlayDismiss, {
	shouldDismissOnEscape,
} from "../../hooks/useOverlayDismiss";
import OverlayFocusContainment from "../overlay-focus-containment";

export type FilterToggleControlProps = {
	className?: string;
	buttonClassName: string;
	buttonActiveClassName: string;
	title: string;
	children: ReactNode;
};

/** Must mount inside FocusScope so focus restoration follows the same open/close lifetime. */
function FilterTogglePanelFocusTarget({
	scopeRef,
	restoreFocusRef,
}: {
	scopeRef: RefObject<HTMLElement | null>;
	restoreFocusRef: RefObject<HTMLElement | null>;
}) {
	useFocusScopeTarget({scopeRef, restoreFocusRef});
	return null;
}

function FilterToggleControl({
	className,
	buttonClassName,
	buttonActiveClassName,
	title,
	children,
}: FilterToggleControlProps) {
	const translate = useTranslate();
	const [isOpen, setIsOpen] = useState(false);
	const triggerRef = useRef<HTMLButtonElement>(null);
	const panelRef = useRef<HTMLDivElement>(null);
	const panelId = useId();

	const handleClose = useCallback(() => setIsOpen(false), []);
	const handleToggle = useCallback(() => {
		setIsOpen((open) => !open);
	}, []);

	const handleTriggerKeyDown = useCallback(
		(event: KeyboardEvent<HTMLButtonElement>) => {
			if (
				isOpen &&
				shouldDismissOnEscape(event.nativeEvent, event.currentTarget)
			) {
				event.preventDefault();
				handleClose();
			}
		},
		[handleClose, isOpen],
	);

	const handlePanelKeyDown = useCallback(
		(event: KeyboardEvent<HTMLDivElement>) => {
			if (shouldDismissOnEscape(event.nativeEvent, event.currentTarget)) {
				event.preventDefault();
				handleClose();
			}
		},
		[handleClose],
	);

	const {pressProps} = usePress({
		onPress: handleToggle,
	});

	const handleOutsideDismiss = useCallback(() => {
		if (!isNestedPlatformModalOpen(panelRef.current)) {
			handleClose();
		}
	}, [handleClose]);

	useOverlayDismiss({
		isActive: isOpen,
		onDismiss: handleOutsideDismiss,
		excludeRefs: [triggerRef, panelRef],
		dismissOnEscape: false,
	});

	let rootClassName = `ms3-filter-toggle-control ms3-filter-toggle-control--${
		isOpen ? "active" : "inactive"
	}`;
	if (className) {
		rootClassName += ` ${className}`;
	}

	return (
		<div className={rootClassName}>
			<button
				{...mergeProps(pressProps, {
					type: "button" as const,
					className: `ms3-filter-button ${
						isOpen ? buttonActiveClassName : buttonClassName
					}`,
					title,
					"aria-label": title,
					"aria-expanded": isOpen,
					"aria-haspopup": "dialog" as const,
					"aria-controls": isOpen ? panelId : undefined,
					onKeyDown: handleTriggerKeyDown,
				})}
				ref={triggerRef}
			>
				<i>{isOpen ? translate("close") : translate("open")}</i>
			</button>

			{isOpen ? (
				<OverlayFocusContainment
					containerRef={panelRef}
					restoreFocus
					// eslint-disable-next-line jsx-a11y/no-autofocus -- React Aria FocusScope moves initial focus into the open dialog.
					autoFocus
				>
					<FilterTogglePanelFocusTarget
						scopeRef={panelRef}
						restoreFocusRef={triggerRef}
					/>
					{/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- Delegate Escape from interactive descendants of the dialog. */}
					<div
						id={panelId}
						role="dialog"
						aria-label={title}
						tabIndex={-1}
						className="ms3-filter-toggle-control__panel"
						ref={panelRef}
						onKeyDown={handlePanelKeyDown}
					>
						{children}
					</div>
				</OverlayFocusContainment>
			) : null}
		</div>
	);
}

export default memo(FilterToggleControl);
