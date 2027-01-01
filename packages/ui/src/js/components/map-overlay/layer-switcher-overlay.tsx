import {
	type KeyboardEvent,
	type RefObject,
	memo,
	useCallback,
	useId,
	useRef,
	useState,
} from "react";
import {mergeProps, usePress} from "react-aria";
import {useSelector} from "react-redux";

import {useTranslate} from "@mapsight/ui-headless/runtime/react";

import {isNestedPlatformModalOpen} from "../../helpers/nested-platform-modal";
import useFocusScopeTarget from "../../hooks/useFocusScopeTarget";
import useOverlayDismiss, {
	shouldDismissOnEscape,
} from "../../hooks/useOverlayDismiss";
import {isViewMobileOrMapOnlySelector} from "../../store/selectors";
import LayerSwitcher from "../layer-switcher";
import Modal from "../modal";
import OverlayFocusContainment from "../overlay-focus-containment";

/** Must mount inside FocusScope so focus restoration follows the same open/close lifetime. */
function LayerSwitcherPanelFocusTarget({
	scopeRef,
	restoreFocusRef,
}: {
	scopeRef: RefObject<HTMLElement | null>;
	restoreFocusRef: RefObject<HTMLElement | null>;
}) {
	useFocusScopeTarget({scopeRef, restoreFocusRef});
	return null;
}

const LayerSwitcherContent = memo(function LayerSwitcherContent({
	isExpanded,
	closeSearch,
	panelId,
	panelRef,
	triggerRef,
}: {
	isExpanded: boolean;
	closeSearch: () => void;
	panelId: string;
	panelRef: RefObject<HTMLDivElement | null>;
	triggerRef: RefObject<HTMLButtonElement | null>;
}) {
	const translate = useTranslate();
	const isMobileOrMapOnly = useSelector(isViewMobileOrMapOnlySelector);

	const handlePanelKeyDown = useCallback(
		(event: KeyboardEvent<HTMLDivElement>) => {
			if (shouldDismissOnEscape(event.nativeEvent, event.currentTarget)) {
				event.preventDefault();
				closeSearch();
			}
		},
		[closeSearch],
	);

	if (isMobileOrMapOnly) {
		return (
			<Modal
				isOpen={isExpanded}
				contentLabel={translate(
					"ui.map-overlay.layer-switcher.modal.label",
				)}
				closeLabel={translate(
					"ui.map-overlay.layer-switcher.closeLayers",
				)}
				headline={translate("ui.map-overlay.layer-switcher.layers")}
				onRequestClose={closeSearch}
			>
				<LayerSwitcher onClose={closeSearch} />
			</Modal>
		);
	}

	if (isExpanded) {
		return (
			<OverlayFocusContainment
				containerRef={panelRef}
				restoreFocus
				// eslint-disable-next-line jsx-a11y/no-autofocus -- React Aria FocusScope moves initial focus into the open dialog.
				autoFocus
			>
				<LayerSwitcherPanelFocusTarget
					scopeRef={panelRef}
					restoreFocusRef={triggerRef}
				/>
				{/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- Delegate Escape from interactive descendants of the dialog. */}
				<div
					ref={panelRef}
					id={panelId}
					role="dialog"
					aria-label={translate(
						"ui.map-overlay.layer-switcher.modal.label",
					)}
					tabIndex={-1}
					onKeyDown={handlePanelKeyDown}
				>
					<LayerSwitcher onClose={closeSearch} />
				</div>
			</OverlayFocusContainment>
		);
	}

	return <div className="ms3-layer-switcher-placeholder" />;
});

function LayerSwitcherOverlay() {
	const translate = useTranslate();
	const [isExpanded, setIsExpanded] = useState(false);
	const triggerRef = useRef<HTMLButtonElement>(null);
	const panelRef = useRef<HTMLDivElement>(null);
	const panelId = useId();
	const isMobileOrMapOnly = useSelector(isViewMobileOrMapOnlySelector);

	// The dialog on mobile covers the button. A second click there came before
	// the dialog and does not mean to close it.
	const isPanelExpanded = isExpanded && !isMobileOrMapOnly;
	const handlePress = useCallback(
		() => setIsExpanded(!isPanelExpanded),
		[isPanelExpanded],
	);
	const handleClose = useCallback(() => setIsExpanded(false), []);

	const handleTriggerKeyDown = useCallback(
		(event: KeyboardEvent<HTMLButtonElement>) => {
			if (
				isPanelExpanded &&
				shouldDismissOnEscape(event.nativeEvent, event.currentTarget)
			) {
				event.preventDefault();
				handleClose();
			}
		},
		[handleClose, isPanelExpanded],
	);

	const {pressProps} = usePress({
		onPress: handlePress,
	});

	const handleOutsideDismiss = useCallback(() => {
		if (!isNestedPlatformModalOpen(panelRef.current)) {
			handleClose();
		}
	}, [handleClose]);

	// Mobile uses a portaled Modal (backdrop / close / Esc); panelRef is desktop-only.
	useOverlayDismiss({
		isActive: isPanelExpanded,
		onDismiss: handleOutsideDismiss,
		excludeRefs: [triggerRef, panelRef],
		dismissOnEscape: false,
	});

	return (
		<div
			className={`ms3-layer-switcher-overlay ${
				isExpanded ? "ms3-layer-switcher-overlay--expanded" : ""
			}`}
		>
			<button
				{...mergeProps(pressProps, {
					type: "button" as const,
					className:
						"ms3-map-overlay__button ms3-map-overlay__button--with-icon ms3-map-overlay__button--layers",
					"aria-expanded": isExpanded,
					"aria-haspopup": "dialog" as const,
					"aria-controls": isPanelExpanded ? panelId : undefined,
					onKeyDown: handleTriggerKeyDown,
				})}
				ref={triggerRef}
			>
				<span className="ms3-map-overlay__button__label">
					<span aria-hidden="true">
						{translate("ui.map-overlay.layer-switcher.layers")}
					</span>

					<span className="ms3-visuallyhidden">
						{translate(
							isPanelExpanded
								? "ui.map-overlay.layer-switcher.closeLayers"
								: "ui.map-overlay.layer-switcher.openLayers",
						)}
					</span>
				</span>
			</button>

			<LayerSwitcherContent
				closeSearch={handleClose}
				isExpanded={isExpanded}
				panelId={panelId}
				panelRef={panelRef}
				triggerRef={triggerRef}
			/>
		</div>
	);
}

export default memo(LayerSwitcherOverlay);
