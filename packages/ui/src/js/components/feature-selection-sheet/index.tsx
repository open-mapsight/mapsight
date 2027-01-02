import {
	type ReactElement,
	type RefObject,
	useCallback,
	useDeferredValue,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import {useDispatch, useSelector} from "react-redux";

import {useTranslate} from "@mapsight/ui-headless/runtime/react";

import {removeFrom} from "@mapsight/core/lib/base/actions";

import {FEATURE_SELECTIONS} from "../../config/constants/controllers";
import {FEATURE_SELECTION_SELECT} from "../../config/feature/selections";
import getFeatureProperty from "../../helpers/get-feature-property";
import useHoldMapSizeDuringTransition from "../../hooks/useHoldMapSizeDuringTransition";
import useHydrated from "../../hooks/useHydrated";
import useMapViewportSync from "../../hooks/useMapViewportSync";
import {
	featureSelectionInfoUiOptionsSelector,
	selectedFeatureSelector,
} from "../../store/selectors";
import BottomSheet from "../bottom-sheet";
import FeatureSelectionInfo from "../feature-selection-info";
import {
	FALLBACK_VIEWPORT_HEIGHT_PX,
	normalizeSnapRatios,
	snapHeightsForViewport,
} from "./snaps";

export type FeatureSelectionSheetProps = {
	/**
	 * Focus restoration when the sheet closes: `true` (default) restores the
	 * opener or falls back to the map control; a ref overrides the target;
	 * `false` disables focus restoration.
	 */
	restoreFocus?: boolean | RefObject<HTMLElement | null>;
};

function viewportHeight(): number {
	return typeof window === "undefined"
		? FALLBACK_VIEWPORT_HEIGHT_PX
		: window.innerHeight || FALLBACK_VIEWPORT_HEIGHT_PX;
}

/**
 * Available layout height shared by the map row and this sheet inside their
 * parent container (excluding non-growing siblings like the app title bar).
 * Returns `null` when layout geometry is unavailable (SSR / JSDOM).
 */
function measureAvailableLayoutHeight(
	sheet: HTMLElement | null,
): number | null {
	const parent = sheet?.parentElement;
	if (!parent || typeof window === "undefined" || parent.clientHeight <= 0) {
		return null;
	}
	let reservedBySiblings = 0;
	for (const child of parent.children) {
		if (child === sheet || !(child instanceof HTMLElement)) {
			continue;
		}
		const style = window.getComputedStyle(child);
		if (style.position === "absolute" || style.position === "fixed") {
			continue;
		}
		if (
			child.classList.contains("ms3-map-row") ||
			Number.parseFloat(style.flexGrow) > 0
		) {
			continue;
		}
		reservedBySiblings +=
			child.getBoundingClientRect().height || child.offsetHeight;
	}
	return Math.max(0, Math.round(parent.clientHeight - reservedBySiblings));
}

/**
 * Selected feature details as an in-flow, resizable {@link BottomSheet} below
 * the map. Rendered by the default app in the map-only view when
 * `uiState.featureSelectionInfo.mapOnlyPresentation` is `"bottomSheet"`.
 *
 * The sheet opens at the smallest snap of `bottomSheetSnaps`. Tapping or
 * dragging the handle, or the arrow keys on it, change the height; the sheet
 * sits in flow below the map row so the map shrinks instead of being covered.
 * Snap heights are clamped to a usable minimum and to the available layout
 * height with room for the map. The details keep their own heading, close
 * button and Escape handling, matching the docked panel.
 */
export default function FeatureSelectionSheet({
	restoreFocus = true,
}: FeatureSelectionSheetProps = {}): ReactElement | null {
	const translate = useTranslate();
	const dispatch = useDispatch();
	const selectedFeature = useSelector(selectedFeatureSelector);
	// Render the opening sheet deferred, so that the map first highlights the
	// selected place and the sheet then moves without waiting for it.
	const isOpen = useDeferredValue(selectedFeature !== null);
	const feature = isOpen ? selectedFeature : null;
	const {bottomSheetSnaps} = useSelector(
		featureSelectionInfoUiOptionsSelector,
	);
	const hydrated = useHydrated();
	const sheetRef = useRef<HTMLDivElement>(null);
	const containerRef = useRef<HTMLElement | null>(null);
	const noTargetRef = useRef<HTMLElement>(null);
	const featureId = feature?.id;

	const [snapIndex, setSnapIndex] = useState(0);
	const [trackedFeatureId, setTrackedFeatureId] = useState(featureId);
	if (trackedFeatureId !== featureId) {
		setTrackedFeatureId(featureId);
		setSnapIndex(0);
	}

	const [availableHeight, setAvailableHeight] = useState<number | null>(null);

	useEffect(() => {
		if (!hydrated || !feature) {
			return;
		}
		const sheet = sheetRef.current;
		const parent = sheet?.parentElement ?? null;
		containerRef.current = parent;

		if (!parent) {
			return;
		}
		const updateAvailableHeight = () => {
			setAvailableHeight(measureAvailableLayoutHeight(sheetRef.current));
		};
		const observed = new Set<Element>();
		const resizeObserver =
			typeof ResizeObserver !== "undefined"
				? new ResizeObserver(updateAvailableHeight)
				: null;

		const syncObservedElements = () => {
			if (!resizeObserver) {
				return;
			}
			const wanted = new Set<Element>([parent]);
			for (const child of parent.children) {
				if (
					child !== sheetRef.current &&
					child instanceof HTMLElement &&
					!child.classList.contains("ms3-map-row")
				) {
					wanted.add(child);
				}
			}
			for (const element of observed) {
				if (!wanted.has(element)) {
					resizeObserver.unobserve(element);
					observed.delete(element);
				}
			}
			for (const element of wanted) {
				if (!observed.has(element)) {
					resizeObserver.observe(element);
					observed.add(element);
				}
			}
		};

		syncObservedElements();

		const mutationObserver =
			typeof MutationObserver !== "undefined"
				? new MutationObserver(() => {
						syncObservedElements();
						updateAvailableHeight();
					})
				: null;
		mutationObserver?.observe(parent, {childList: true});

		return () => {
			mutationObserver?.disconnect();
			resizeObserver?.disconnect();
		};
	}, [hydrated, feature]);

	const ratios = useMemo(
		() => normalizeSnapRatios(bottomSheetSnaps),
		[bottomSheetSnaps],
	);
	// Server and hydrating renders share fixed heights; the browser then
	// measures the viewport and parent container (re-run on resize).
	const snaps = useMemo(
		() =>
			hydrated
				? () =>
						snapHeightsForViewport(
							ratios,
							viewportHeight(),
							measureAvailableLayoutHeight(sheetRef.current) ??
								availableHeight ??
								undefined,
						)
				: snapHeightsForViewport(ratios, FALLBACK_VIEWPORT_HEIGHT_PX),
		[availableHeight, hydrated, ratios],
	);

	const {scheduleMapViewportSync} = useMapViewportSync({
		isOpen: !!feature,
		syncKey: featureId,
		clearSelectionsOnDismiss: false,
	});

	useHoldMapSizeDuringTransition(sheetRef, "bottom", {
		opening: !isOpen && selectedFeature !== null,
		mounted: feature !== null,
	});

	const dismissSelection = useCallback(() => {
		if (featureId === undefined) {
			return;
		}
		dispatch(
			removeFrom(
				[FEATURE_SELECTIONS, FEATURE_SELECTION_SELECT, "features"],
				featureId,
			),
		);
	}, [dispatch, featureId]);

	const handleSnapChange = useCallback((index: number) => {
		setSnapIndex(index);
	}, []);

	const focusFallbackControl = useCallback(() => {
		const container = containerRef.current;
		const scope = container?.closest(".ms3-wrapper") ?? container;
		if (!scope?.isConnected) {
			return;
		}
		const candidates = [
			scope.querySelector<HTMLElement>(".ms3-map-target[tabindex]"),
			scope.querySelector<HTMLElement>(
				'button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
			),
		];
		for (const candidate of candidates) {
			if (candidate?.isConnected && !candidate.closest("[inert]")) {
				candidate.focus({preventScroll: true});
				return;
			}
		}
	}, []);

	const snapValueText = useCallback(
		(_index: number, height: number) =>
			translate("ui.feature-selection-sheet.snap-value").replace(
				"{percent}",
				String(
					Math.round(
						(height /
							(hydrated
								? viewportHeight()
								: FALLBACK_VIEWPORT_HEIGHT_PX)) *
							100,
					),
				),
			),
		[hydrated, translate],
	);

	if (!feature) {
		return null;
	}

	const name = getFeatureProperty(feature, "name");

	return (
		<BottomSheet
			ref={sheetRef}
			open
			className="ms3-feature-selection-sheet"
			snaps={snaps}
			snapIndex={snapIndex}
			scrollFromSnapIndex={0}
			label={
				typeof name === "string" && name
					? name
					: translate("ui.feature-selection-sheet.label")
			}
			resizeLabel={translate("ui.feature-selection-sheet.resize")}
			snapValueText={snapValueText}
			// A ref without a target still returns the focus to the opener, but
			// Tab leaves the sheet in page order and not after the opener.
			restoreFocus={restoreFocus === true ? noTargetRef : restoreFocus}
			fallbackFocus={focusFallbackControl}
			// The details render their own close button.
			hideCloseButton
			onDismiss={dismissSelection}
			onSnapChange={handleSnapChange}
			onHeightChange={scheduleMapViewportSync}
		>
			<FeatureSelectionInfo
				feature={feature}
				enableKeyboardControl={true}
				landmark={false}
				restoreFocus={false}
			/>
		</BottomSheet>
	);
}
