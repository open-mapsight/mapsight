import type {RefObject} from "react";
import {useCallback, useLayoutEffect} from "react";

import slidePanel, {getTransitions} from "../helpers/slide-panel";
import useMapController from "./useMapController";

type Options = {
	/** Whether the panel is about to open: hold the map from then on. */
	opening?: boolean;
	/** For a panel that only exists while open: whether it does. */
	mounted?: boolean;
};

/** Height that the panel transitions to, as far as the transition tells. */
function getFinalHeight(panel: HTMLElement) {
	for (const {effect} of getTransitions(panel)) {
		const keyframe = (effect as KeyframeEffect).getKeyframes().at(-1);
		const height = String(keyframe?.height ?? keyframe?.maxHeight);
		if (height.endsWith("px")) {
			return Number.parseFloat(height);
		}
	}
}

/**
 * Draw the map once instead of in every frame while a panel opens or closes
 * beside it: the map keeps the size it has without the panel until the panel's
 * CSS transition ends.
 *
 * The panel slides over the map, which stays in place meanwhile. If the
 * selected place would be covered, the map moves it into view: after a panel on
 * the left has opened, or along with a panel at the bottom, where little of the
 * map remains.
 *
 * @param panelRef element whose CSS transition takes space from the map
 * @param side side of the map on which the panel opens
 */
export default function useHoldMapSizeDuringTransition(
	panelRef: RefObject<HTMLElement | null>,
	side: "left" | "bottom",
	{opening, mounted}: Options = {},
) {
	const controller = useMapController();

	const getSizeWithoutPanel = useCallback((): [number, number] => {
		const target = controller?.getMap()?.getTargetElement();
		const {offsetWidth: width = 0, offsetHeight: height = 0} = target ?? {};
		const panel = panelRef.current;
		return side === "left"
			? [width + (panel?.offsetWidth ?? 0), height]
			: [width, height + (panel?.offsetHeight ?? 0)];
	}, [controller, panelRef, side]);
	const hold = useCallback(
		(padding?: [number, number, number, number]) =>
			controller?.holdSize(
				getSizeWithoutPanel(),
				side === "left" ? "right" : "top",
				padding,
			) ?? (() => {}),
		[controller, getSizeWithoutPanel, side],
	);
	/** Release in the next frame, or after the transition that runs by then. */
	const releaseAfterTransition = useCallback(
		(release: () => void) =>
			requestAnimationFrame(() => {
				const transitions = getTransitions(panelRef.current);
				if (transitions.length) {
					void Promise.allSettled(
						transitions.map(({finished}) => finished),
					).then(release);
				} else {
					release();
				}
			}),
		[panelRef],
	);

	useLayoutEffect(() => {
		if (opening) {
			const release = hold();
			return () => {
				releaseAfterTransition(release);
			};
		}
	}, [hold, opening, releaseAfterTransition]);

	useLayoutEffect(() => {
		const panel = panelRef.current;
		if (mounted === false || !panel) {
			return;
		}

		let release = () => {};
		let stopSlide = () => {};
		const handleRun = (event: TransitionEvent) => {
			if (event.target !== panel) {
				return;
			}
			stopSlide();
			const covered = side === "bottom" && getFinalHeight(panel);
			release = hold(covered ? [0, 0, covered, 0] : undefined);
			stopSlide = slidePanel(
				panel,
				side,
				controller
					?.getMap()
					?.getTargetElement()
					?.closest(".ms3-map-wrapper"),
			);
		};
		const handleEnd = (event: TransitionEvent) => {
			if (event.target === panel) {
				stopSlide();
				release();
			}
		};
		panel.addEventListener("transitionrun", handleRun);
		panel.addEventListener("transitionend", handleEnd);
		panel.addEventListener("transitioncancel", handleEnd);

		let frame = 0;
		if (mounted) {
			release = hold();
			frame = releaseAfterTransition(release);
		}

		return () => {
			panel.removeEventListener("transitionrun", handleRun);
			panel.removeEventListener("transitionend", handleEnd);
			panel.removeEventListener("transitioncancel", handleEnd);
			cancelAnimationFrame(frame);
			stopSlide();
			release();
			if (mounted) {
				// The panel disappears at once. Unless the layout changes along
				// with it, the map only takes its space back.
				const size = getSizeWithoutPanel();
				queueMicrotask(() => {
					if (getSizeWithoutPanel().join() === size.join()) {
						hold()();
					}
				});
			}
		};
	}, [
		controller,
		getSizeWithoutPanel,
		hold,
		mounted,
		panelRef,
		releaseAfterTransition,
		side,
	]);
}
