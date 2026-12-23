type Side = "left" | "bottom";

const REQUIRED_CSS = "(overflow: clip) and (translate: 0)";
const SIDES = {
	left: {
		properties: ["width"],
		minSize: "minWidth",
		margin: "marginRight",
		overflow: "overflowX",
		controls:
			".ms3-map-overlay__area--top-left, .ms3-map-overlay__area--bottom-left",
		translate: (px: number) => `${px}px 0`,
	},
	bottom: {
		properties: ["height", "max-height"],
		minSize: "minHeight",
		margin: "marginTop",
		overflow: "overflowY",
		controls:
			".ms3-map-overlay__area--bottom-left, .ms3-map-overlay__area--bottom-right",
		translate: (px: number) => `0 ${-px}px`,
	},
} as const;

/** CSS transitions that run on a panel. */
export function getTransitions(panel: HTMLElement | null) {
	return (panel?.getAnimations?.() ?? []).filter(
		(animation): animation is CSSTransition =>
			"transitionProperty" in animation,
	);
}

/** Sizes in px between which a transition changes a panel, if it tells. */
function getTransitionSizes({effect, transitionProperty}: CSSTransition) {
	const property =
		transitionProperty === "max-height" ? "maxHeight" : transitionProperty;
	const sizes = (effect as KeyframeEffect)
		.getKeyframes()
		.map((keyframe) => String(keyframe[property]));
	return sizes.length > 1 && sizes.every((size) => size.endsWith("px"))
		? sizes.map((size) => Number.parseFloat(size))
		: undefined;
}

/** Whether the content of a panel fills it up to the given height. */
function hasContentHeight(panel: HTMLElement, height: number) {
	// Unstretched, the content has its own height.
	panel.style.alignItems = "flex-start";
	const {scrollHeight} = panel;
	panel.style.alignItems = "";
	return scrollHeight >= Math.floor(height);
}

/**
 * Show the CSS transition that opens or closes a panel beside the map as a
 * slide: the panel takes its full size at once, lies over the map and only
 * moves. The browser does that without painting in every frame, and goes on
 * while the page is busy.
 *
 * The transition continues underneath. It provides the timing and its events,
 * and its size applies again as soon as the slide stops. Without a transition
 * between known sizes nothing changes.
 *
 * @param panel panel in the layout beside the map
 * @param side side of the map on which the panel is
 * @param map element whose controls move along with the edge of the panel
 * @returns stops the slide; to be called when the transition ends
 */
export default function slidePanel(
	panel: HTMLElement,
	side: Side,
	map?: Element | null,
): () => void {
	const {properties, minSize, margin, overflow, controls, translate} =
		SIDES[side];
	const transition = getTransitions(panel).find(({transitionProperty}) =>
		(properties as readonly string[]).includes(transitionProperty),
	);
	const sizes = transition && getTransitionSizes(transition);
	const parent = panel.parentElement;
	if (!sizes || !parent || !globalThis.CSS?.supports?.(REQUIRED_CSS)) {
		return () => {};
	}
	const fullSize = Math.max(...sizes);
	if (
		transition.transitionProperty === "max-height" &&
		!hasContentHeight(panel, fullSize)
	) {
		return () => {};
	}

	panel.style[minSize] = `${fullSize}px`;
	panel.style[margin] = `${
		side === "left" ? -panel.offsetWidth : -panel.offsetHeight
	}px`;
	// Not a scroll container, unlike with `hidden`.
	const parentOverflow = parent.style[overflow];
	parent.style[overflow] = "clip";

	const timing = {...transition.effect!.getTiming(), fill: "both"} as const;
	const slide = (elements: Iterable<Element>, by: (size: number) => number) =>
		Array.from(elements, (element) =>
			element.animate(
				sizes.map((size) => ({translate: translate(by(size))})),
				timing as KeyframeAnimationOptions,
			),
		);
	const slides = [
		...slide([panel], (size) => size - fullSize),
		...slide(map?.querySelectorAll(controls) ?? [], (size) => size),
	];
	if (side === "left") {
		// The content stays in place, uncovered by the edge of the panel.
		panel.style[overflow] = "clip";
		slides.push(...slide(panel.children, (size) => fullSize - size));
	}
	// The slide starts with its first frame, however long that takes. Let the
	// transition end together with it.
	slides[0]!.ready.then(
		({startTime}) => {
			if (transition.playState === "running") {
				transition.startTime = startTime;
			}
		},
		() => {}, // stopped before
	);

	return () => {
		slides.forEach((animation) => animation.cancel());
		Object.assign(panel.style, {
			[minSize]: "",
			[margin]: "",
			[overflow]: "",
		});
		parent.style[overflow] = parentOverflow;
	};
}
