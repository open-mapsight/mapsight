import {
	type KeyboardEvent as ReactKeyboardEvent,
	useCallback,
	useId,
	useRef,
} from "react";

import {useTranslate} from "@mapsight/ui-headless/runtime/react";

import {
	SCREEN_DIRECTIONS,
	type ScreenDirection,
	screenDirectionForKey,
} from "@mapsight/core/lib/spatial-navigation/engine";

import {useAnnouncements} from "./announcements";
import useSpatialNavigation, {
	type SpatialNavigationSettings,
} from "./useSpatialNavigation";

export {default as useSpatialNavigation} from "./useSpatialNavigation";
export type {SpatialNavigationSettings} from "./useSpatialNavigation";
export type {SpatialViewSnapshot} from "./view-state";
export {readSpatialViewSnapshot} from "./view-state";

export type SpatialNavigationControlProps = SpatialNavigationSettings & {
	/** Visible title and group name. Defaults to "Explore by direction". */
	label?: string;
	className?: string;
};

const ARROW_ROTATION: Record<ScreenDirection, number> = {
	up: 0,
	right: 90,
	down: 180,
	left: 270,
};

/** Decorative arrow; an SVG keeps symbol characters out of the button text. */
function ArrowIcon({direction}: {direction: ScreenDirection}) {
	return (
		<svg
			className="ms3-spatial-nav__icon"
			viewBox="0 0 24 24"
			width="20"
			height="20"
			aria-hidden="true"
			focusable="false"
		>
			<path
				fill="currentColor"
				transform={`rotate(${ARROW_ROTATION[direction]} 12 12)`}
				d="M12 3 4.5 10.5h5.25V21h4.5V10.5h5.25z"
			/>
		</svg>
	);
}

/**
 * Opt-in companion control that moves between visible point features by
 * screen direction. Arrow keys, Home and Page Up/Down are handled only while
 * focus is on one of its own buttons; everything else keeps its behaviour.
 *
 * Moves set the cursor selection (`preselect` by default), like arrow keys in
 * the feature list. The main button opens the details through the standard
 * feature selection, and the details' focus scope returns focus to it.
 */
export default function SpatialNavigationControl({
	label,
	className = "",
	...settings
}: SpatialNavigationControlProps) {
	const translate = useTranslate();
	const {countText, directionLabel, stackText} = useAnnouncements();
	const {containerRef, ...navigation} = useSpatialNavigation(settings);
	const titleId = useId();
	const hintId = useId();
	const statusId = useId();

	const mainButtonRef = useRef<HTMLButtonElement>(null);
	// The stack button goes away with the stack; its focus stays in the control.
	const stackButtonRef = useCallback(
		(button: HTMLButtonElement) => () => {
			if (button.matches(":focus")) {
				mainButtonRef.current?.focus();
			}
		},
		[],
	);

	// On each button, so keys elsewhere (list, map, page) are never handled.
	const onKeyDown = (
		event: ReactKeyboardEvent<HTMLButtonElement>,
		fromStack = false,
	) => {
		if (
			event.defaultPrevented ||
			event.altKey ||
			event.ctrlKey ||
			event.metaKey ||
			event.shiftKey ||
			event.nativeEvent.isComposing
		) {
			return;
		}
		const direction = screenDirectionForKey(event.key);
		if (fromStack && (direction || event.key === "Home")) {
			mainButtonRef.current?.focus();
		}
		if (direction) {
			event.preventDefault();
			navigation.move(direction);
		} else if (event.key === "Home") {
			event.preventDefault();
			navigation.nearest();
		} else if (event.key === "PageDown" || event.key === "PageUp") {
			event.preventDefault();
			navigation.cycle(event.key === "PageDown" ? 1 : -1);
		}
	};

	const {activeId, activeName, activeVisible, activeStack} = navigation;
	const currentText = !activeId
		? translate("ui.spatial-navigation.start")
		: activeVisible
			? translate("ui.spatial-navigation.current").replace(
					"{name}",
					activeName ?? activeId,
				)
			: translate("ui.spatial-navigation.current.hidden").replace(
					"{name}",
					activeName ?? activeId,
				);
	const stacked = activeStack && activeStack.size > 1;
	const statusText = [
		countText(navigation.visibleCount),
		stacked ? stackText(activeStack) : "",
	]
		.filter(Boolean)
		.join(" · ");

	return (
		<div
			ref={containerRef}
			role="group"
			aria-labelledby={titleId}
			className={`ms3-spatial-nav ${className}`.trim()}
			data-ms3-spatial-nav-current={activeId ?? ""}
			data-ms3-spatial-nav-visible={navigation.visibleCount}
		>
			<p id={titleId} className="ms3-spatial-nav__title">
				{label ?? translate("ui.spatial-navigation.title")}
			</p>
			<div className="ms3-spatial-nav__pad">
				<button
					ref={mainButtonRef}
					type="button"
					className="ms3-spatial-nav__current"
					aria-describedby={`${statusId} ${hintId}`}
					aria-keyshortcuts="ArrowUp ArrowRight ArrowDown ArrowLeft Home PageDown PageUp"
					onClick={navigation.openDetails}
					onKeyDown={onKeyDown}
				>
					{currentText}
				</button>
				{SCREEN_DIRECTIONS.map((direction) => (
					<button
						key={direction}
						type="button"
						tabIndex={-1}
						className={`ms3-spatial-nav__direction ms3-spatial-nav__direction--${direction}`}
						aria-label={directionLabel(
							direction,
							navigation.rotation,
							navigation.directionFrame,
						)}
						data-direction={direction}
						onClick={() => navigation.move(direction)}
						onKeyDown={onKeyDown}
					>
						<ArrowIcon direction={direction} />
					</button>
				))}
			</div>
			<div className="ms3-spatial-nav__actions">
				<button
					type="button"
					tabIndex={-1}
					className="ms3-spatial-nav__action"
					aria-keyshortcuts="Home"
					onClick={navigation.nearest}
					onKeyDown={onKeyDown}
				>
					{translate("ui.spatial-navigation.nearest")}
				</button>
				{stacked && (
					<button
						ref={stackButtonRef}
						type="button"
						tabIndex={-1}
						className="ms3-spatial-nav__action"
						aria-keyshortcuts="PageDown"
						onClick={() => navigation.cycle(1)}
						onKeyDown={(event) => onKeyDown(event, true)}
					>
						{translate("ui.spatial-navigation.next-in-stack")}
					</button>
				)}
			</div>
			<p id={statusId} className="ms3-spatial-nav__status">
				{statusText}
			</p>
			<p id={hintId} className="ms3-spatial-nav__hint">
				{translate("ui.spatial-navigation.hint")}
			</p>
			<div
				className="ms3-spatial-nav__announcement"
				role="status"
				aria-live="polite"
				aria-atomic="true"
			>
				{navigation.announcement}
			</div>
		</div>
	);
}
