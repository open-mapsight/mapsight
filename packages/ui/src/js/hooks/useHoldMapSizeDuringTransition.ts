import type {RefObject} from "react";
import {useLayoutEffect} from "react";

import useMapController from "./useMapController";

/**
 * Draw the map once instead of in every frame while a panel opens or closes
 * beside it: the map keeps the size it has without the panel until the panel's
 * CSS transition ends.
 *
 * The panel covers and uncovers the map, which stays in place meanwhile. If the
 * selected place is covered afterwards, the map moves it into view then.
 *
 * @param panelRef element whose CSS transition takes space from the map
 * @param side side of the map on which the panel opens
 * @param mounted for a panel that only exists while open: whether it does
 */
export default function useHoldMapSizeDuringTransition(
	panelRef: RefObject<HTMLElement | null>,
	side: "left" | "bottom",
	mounted?: boolean,
) {
	const controller = useMapController();

	useLayoutEffect(() => {
		const panel = panelRef.current;
		if (mounted === false || !panel || !controller) {
			return;
		}

		const getSizeWithoutPanel = (): [number, number] => {
			const target = controller.getMap()?.getTargetElement();
			const {offsetWidth: width = 0, offsetHeight: height = 0} =
				target ?? {};
			return side === "left"
				? [width + panel.offsetWidth, height]
				: [width, height + panel.offsetHeight];
		};

		let release = () => {};
		const hold = () => {
			release = controller.holdSize(
				getSizeWithoutPanel(),
				side === "left" ? "right" : "top",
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
			hold();
			frame = requestAnimationFrame(() => {
				if (!panel.getAnimations?.().length) {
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
				// The panel disappears at once. Unless the layout changes along
				// with it, the map only takes its space back.
				const size = getSizeWithoutPanel();
				queueMicrotask(() => {
					if (getSizeWithoutPanel().join() === size.join()) {
						hold();
						release();
					}
				});
			}
		};
	}, [controller, mounted, panelRef, side]);
}
