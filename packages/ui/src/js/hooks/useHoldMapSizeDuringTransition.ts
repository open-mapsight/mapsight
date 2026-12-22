import type {RefObject} from "react";
import {useLayoutEffect, useRef} from "react";
import {useSelector} from "react-redux";

import {mapExtentFromFeature} from "@mapsight/ui-headless/helpers/geo";

import {selectedFeatureSelector} from "../store/selectors";
import useMapController from "./useMapController";

/** Lowest position of the place in the map above a bottom sheet. */
const LOWEST_PLACE_POSITION = 0.75;

/**
 * Draw the map once instead of in every frame while a panel opens or closes
 * beside it: the map keeps the size it has without the panel until the panel's
 * CSS transition ends. The selected place stays visible meanwhile.
 *
 * A panel that is always mounted moves the map while opening and back while
 * closing. A bottom sheet disappears at once, so it covers the map instead and
 * moves it only as far as the place needs.
 *
 * @param panelRef element whose CSS transition takes space from the map
 * @param axis axis along which the panel and the map share their space
 * @param mounted for a bottom sheet, which only exists while open: whether it
 *   does
 */
export default function useHoldMapSizeDuringTransition(
	panelRef: RefObject<HTMLElement | null>,
	axis: "x" | "y",
	mounted?: boolean,
) {
	const controller = useMapController();
	const feature = useSelector(selectedFeatureSelector);
	const placeRef = useRef<[number, number]>(undefined);

	useLayoutEffect(() => {
		const extent = feature && mapExtentFromFeature(feature);
		// Kept after deselection: closing reverses the shift of opening.
		if (extent) {
			placeRef.current = [
				(extent[0] + extent[2]) / 2,
				(extent[1] + extent[3]) / 2,
			];
		}
	}, [feature]);

	useLayoutEffect(() => {
		const panel = panelRef.current;
		if (mounted === false || !panel || !controller) {
			return;
		}

		const getSizeWithoutPanel = (): [number, number] => {
			const target = controller.getMap()?.getTargetElement();
			const {offsetWidth: width = 0, offsetHeight: height = 0} =
				target ?? {};
			return axis === "x"
				? [width + panel.offsetWidth, height]
				: [width, height + panel.offsetHeight];
		};

		const getSheetAnchor = (height: number) => {
			const map = controller.getMap();
			const mapHeight = map?.getSize()?.[1] ?? 0;
			const placeY =
				(placeRef.current &&
					map?.getPixelFromCoordinate(placeRef.current)?.[1]) ??
				0;
			// The inline height is the one the sheet is transitioning to.
			const sheetHeight =
				Number.parseFloat(panel.style.height) || panel.offsetHeight;
			const visibleHeight = height - sheetHeight;
			const covered = Math.max(mapHeight - visibleHeight, 0);
			const shift = Math.min(
				Math.max(placeY - LOWEST_PLACE_POSITION * visibleHeight, 0),
				covered,
			);
			// Shrinking the map by `covered` around this pixel moves it by `shift`.
			return map?.getCoordinateFromPixel([
				0,
				covered && (shift / covered) * mapHeight,
			]);
		};

		let release = () => {};
		const hold = () => {
			// Selecting may have requested a fit. The map is not held while it runs.
			controller.startPendingAnimation();
			const size = getSizeWithoutPanel();
			release = controller.holdSize(
				size,
				mounted ? getSheetAnchor(size[1]) : placeRef.current,
			);
		};
		const handleRun = (event: TransitionEvent) => {
			if (event.target === panel) {
				hold();
			}
		};
		const handleEnd = (event: TransitionEvent) => {
			if (event.target === panel) {
				release();
			}
		};
		panel.addEventListener("transitionrun", handleRun);
		panel.addEventListener("transitionend", handleEnd);
		panel.addEventListener("transitioncancel", handleEnd);

		let frame = 0;
		if (mounted) {
			// The view may have changed along with the panel: resize around the
			// centre before anchoring.
			controller.holdSize(getSizeWithoutPanel());
			hold();
			frame = requestAnimationFrame(() => {
				if (!panel.getAnimations?.().length) {
					hold();
					release();
				}
			});
		}

		return () => {
			panel.removeEventListener("transitionrun", handleRun);
			panel.removeEventListener("transitionend", handleEnd);
			panel.removeEventListener("transitioncancel", handleEnd);
			cancelAnimationFrame(frame);
			release();
			if (mounted) {
				// The panel disappears at once. If the map only takes its space
				// back, uncover it below the panel instead of moving it.
				const size = getSizeWithoutPanel();
				const topLeft = controller
					.getMap()
					?.getCoordinateFromPixel([0, 0]);
				queueMicrotask(() => {
					if (getSizeWithoutPanel().join() === size.join()) {
						controller.holdSize(size, topLeft)();
					}
				});
			}
		};
	}, [axis, controller, mounted, panelRef]);
}
