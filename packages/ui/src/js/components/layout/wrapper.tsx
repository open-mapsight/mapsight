import type {HTMLAttributes, ReactNode} from "react";
import {memo, useContext, useEffect, useId, useRef} from "react";
import {useDispatch, useSelector} from "react-redux";

import {useTranslate} from "@mapsight/ui-headless/runtime/react";

import {VIEW_FULLSCREEN} from "../../config/constants/app";
import {announceStatus} from "../../helpers/announce-status";
import {ComponentsContext} from "../../helpers/components";
import {isNestedPlatformModalOpen} from "../../helpers/nested-platform-modal";
import {isOverlayChromeView, pairedView} from "../../helpers/view-pairing";
import useInertOutside from "../../hooks/useInertOutside";
import {shouldDismissOnEscape} from "../../hooks/useOverlayDismiss";
import {setView} from "../../store/actions";
import {
	isEmbeddedMapSelector,
	mapVisible,
	viewSelector,
} from "../../store/selectors";
import ErrorBoundary from "../error-boundary";
import OverlayFocusContainment from "../overlay-focus-containment";
import SkipLinks from "./skip-links";

import "./host-slots";

export type AppWrapperProps = HTMLAttributes<HTMLDivElement> & {
	children?: ReactNode;
};

function AppWrapper({
	children,
	className: classNameProp = "",
	...attributes
}: AppWrapperProps) {
	const translate = useTranslate();
	const dispatch = useDispatch();
	const view = useSelector(viewSelector);
	const isEmbeddedMap = useSelector(isEmbeddedMapSelector);
	const isMapVisible = useSelector(mapVisible);
	const {AppWrapperStart} = useContext(ComponentsContext);
	const wrapperRef = useRef<HTMLDivElement>(null);
	const returnFocusRef = useRef<HTMLElement | null>(null);
	const descriptionId = useId();

	const isOverlayView = isOverlayChromeView(view);

	const overlayLabel = isOverlayView
		? translate(
				view === VIEW_FULLSCREEN
					? "ui.wrapper.overlay.fullscreen"
					: "ui.wrapper.overlay.mapOnly",
			)
		: undefined;
	const escapeHint = translate("ui.wrapper.overlay.escape");
	const announcement = overlayLabel
		? `${overlayLabel}. ${escapeHint}`
		: undefined;

	// Capture the previously focused element before useInertOutside marks
	// outside host chrome inert (which can blur an outside opener).
	useEffect(() => {
		if (!isOverlayView) {
			return;
		}
		const active = document.activeElement;
		returnFocusRef.current =
			active instanceof HTMLElement && active !== document.body
				? active
				: null;
	}, [isOverlayView]);

	useInertOutside(wrapperRef, isOverlayView);

	// Declared after useInertOutside so cleanup runs after host siblings are
	// un-inerted and focus can return cleanly to an outside opener.
	useEffect(() => {
		if (!isOverlayView) {
			return;
		}

		const wrapper = wrapperRef.current;
		if (wrapper && !isNestedPlatformModalOpen(wrapper)) {
			const active = document.activeElement;
			if (!(active instanceof HTMLElement) || !wrapper.contains(active)) {
				wrapper.focus({preventScroll: true});
			}
		}

		return () => {
			const target = returnFocusRef.current;
			returnFocusRef.current = null;
			if (
				target &&
				target.isConnected &&
				!target.closest("[inert]") &&
				!isNestedPlatformModalOpen(wrapper)
			) {
				target.focus({preventScroll: true});
			}
		};
	}, [isOverlayView]);

	useEffect(() => {
		if (announcement) {
			announceStatus(announcement);
		}
	}, [announcement]);

	// Document-level bubble Escape runs after React bubble handlers and
	// document.body listeners (e.g. ToolOverlay), so inner overlays win first.
	useEffect(() => {
		if (!isOverlayView) {
			return;
		}

		const onKeyDown = (event: KeyboardEvent) => {
			if (isNestedPlatformModalOpen(wrapperRef.current)) {
				return;
			}
			if (shouldDismissOnEscape(event, wrapperRef.current, "document")) {
				event.preventDefault();
				dispatch(setView(pairedView(view)));
			}
		};

		document.addEventListener("keydown", onKeyDown);
		return () => document.removeEventListener("keydown", onKeyDown);
	}, [dispatch, isOverlayView, view]);

	const className = [
		"ms3-wrapper",
		`ms3-wrapper--${view}`,
		isEmbeddedMap ? "ms3-wrapper--embedded" : "",
		isMapVisible ? "" : "ms3-wrapper--withoutmap",
		classNameProp,
	]
		.filter(Boolean)
		.join(" ");

	return (
		<OverlayFocusContainment
			active={isOverlayView}
			containerRef={wrapperRef}
		>
			<div
				{...attributes}
				ref={wrapperRef}
				className={className}
				role={isOverlayView ? "dialog" : undefined}
				aria-modal={isOverlayView ? true : undefined}
				aria-label={overlayLabel}
				aria-describedby={isOverlayView ? descriptionId : undefined}
				tabIndex={isOverlayView ? -1 : undefined}
			>
				<SkipLinks rootRef={wrapperRef} />
				{isOverlayView ? (
					<p id={descriptionId} className="ms3-visuallyhidden">
						{escapeHint}
					</p>
				) : null}
				{AppWrapperStart ? (
					<ErrorBoundary variant="region">
						<AppWrapperStart />
					</ErrorBoundary>
				) : null}
				{children}
			</div>
		</OverlayFocusContainment>
	);
}

export default memo(AppWrapper);
