import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import slidePanel from "./slide-panel";

type Slide = {
	element: Element;
	keyframes: unknown;
	timing: unknown;
	start: (startTime: number) => void;
	cancel: ReturnType<typeof vi.fn>;
};
let slides: Slide[];

function setup(
	transitionProperty: string,
	sizes: (string | undefined)[],
	contentHeight = 240,
) {
	document.body.innerHTML = `<div id="parent">
		<div id="panel"><div id="content"></div></div>
		<div id="map">
			<div class="ms3-map-overlay__area--top-left"></div>
			<div class="ms3-map-overlay__area--top-right"></div>
			<div class="ms3-map-overlay__area--bottom-left"></div>
			<div class="ms3-map-overlay__area--bottom-right"></div>
		</div>
	</div>`;
	const [parent, panel, map] = ["parent", "panel", "map"].map((id) =>
		document.getElementById(id)!,
	) as [HTMLElement, HTMLElement, HTMLElement];
	// A border of 1 px on top of the size.
	const withBorder = (size: string) => (Number.parseFloat(size) || 0) + 1;
	Object.defineProperties(panel, {
		offsetWidth: {get: () => withBorder(panel.style.minWidth)},
		offsetHeight: {get: () => withBorder(panel.style.minHeight)},
		scrollHeight: {
			get: () =>
				panel.style.alignItems === "flex-start" ? contentHeight : 2,
		},
	});
	const property =
		transitionProperty === "max-height" ? "maxHeight" : transitionProperty;
	const transition = {
		transitionProperty,
		playState: "running",
		startTime: 100,
		effect: {
			getKeyframes: () => sizes.map((size) => ({[property]: size})),
			getTiming: () => ({
				duration: 300,
				easing: "ease-in",
				fill: "backwards",
			}),
		},
	};
	panel.getAnimations = () => [transition as unknown as Animation];
	return {parent, panel, map, transition};
}

/** Offsets of the slides by the element that they move. */
function getOffsets() {
	return slides.map(({element, keyframes}) => [
		element.id || element.className.split("--")[1],
		...(keyframes as {translate: string}[]).map(({translate}) => translate),
	]);
}

beforeEach(() => {
	slides = [];
	vi.stubGlobal("CSS", {supports: () => true});
	Element.prototype.animate = function (keyframes, timing) {
		let start = (_startTime: number) => {};
		const slide = {
			ready: new Promise((resolve) => {
				start = (startTime) => resolve({startTime});
			}),
			cancel: vi.fn(),
		};
		slides.push({element: this, keyframes, timing, start, ...slide});
		return slide as unknown as Animation;
	};
});
afterEach(() => {
	vi.unstubAllGlobals();
	delete (Element.prototype as Partial<Element>).animate;
	document.body.innerHTML = "";
});

describe("slidePanel", () => {
	it("uncovers a panel on the left, along with the controls beside it", () => {
		const {parent, panel, map} = setup("width", ["0px", "320px"]);
		parent.style.overflowX = "auto";

		const stop = slidePanel(panel, "left", map);
		expect(panel.style.cssText).toBe(
			"min-width: 320px; margin-right: -321px; overflow-x: clip;",
		);
		expect(parent.style.overflowX).toBe("clip");
		expect(getOffsets()).toEqual([
			["panel", "-320px 0", "0px 0"],
			["top-left", "0px 0", "320px 0"],
			["bottom-left", "0px 0", "320px 0"],
			["content", "320px 0", "0px 0"],
		]);
		for (const {timing} of slides) {
			expect(timing).toEqual({
				duration: 300,
				easing: "ease-in",
				fill: "both",
			});
		}

		stop();
		expect(panel.style.cssText).toBe("");
		expect(parent.style.overflowX).toBe("auto");
		for (const {cancel} of slides) {
			expect(cancel).toHaveBeenCalledOnce();
		}
	});

	it("moves a panel at the bottom between two heights", () => {
		const {parent, panel, map} = setup("height", ["400px", "250.5px"]);
		const stop = slidePanel(panel, "bottom", map);
		expect(panel.style.cssText).toBe(
			"min-height: 400px; margin-top: -401px;",
		);
		expect(parent.style.overflowY).toBe("clip");
		expect(getOffsets()).toEqual([
			["panel", "0 0px", "0 149.5px"],
			["bottom-left", "0 -400px", "0 -250.5px"],
			["bottom-right", "0 -400px", "0 -250.5px"],
		]);
		stop();
		expect(panel.style.cssText).toBe("");
		expect(parent.style.cssText).toBe("");
	});

	it("lets the transition end together with the slide", async () => {
		const {panel, transition} = setup("width", ["0px", "320px"]);
		slidePanel(panel, "left");
		slides[0]!.start(180);
		await Promise.resolve();
		expect(transition.startTime).toBe(180);
	});

	it("does not start a cancelled transition again", async () => {
		const {panel, transition} = setup("width", ["0px", "320px"]);
		slidePanel(panel, "left");
		transition.playState = "idle";
		slides[0]!.start(180);
		await Promise.resolve();
		expect(transition.startTime).toBe(100);
	});

	it("slides by the maximum height if the content is that high", () => {
		const {panel} = setup("max-height", ["0px", "240px"]);
		slidePanel(panel, "bottom");
		expect(panel.style.minHeight).toBe("240px");
		expect(panel.style.alignItems).toBe("");
	});

	it.each([
		["another property", "flex-basis", ["0px", "320px"]],
		["a relative size", "height", ["0px", "50%"]],
		["an unknown size", "height", [undefined, "320px"]],
		["content below the maximum height", "max-height", ["0px", "300px"]],
	] as const)("leaves a transition of %s alone", (_, property, sizes) => {
		const {parent, panel} = setup(property, [...sizes]);
		slidePanel(panel, "bottom")();
		expect(slides).toEqual([]);
		expect(panel.style.cssText).toBe("");
		expect(parent.style.cssText).toBe("");
	});

	it("leaves the transition alone where the browser lacks the CSS", () => {
		vi.stubGlobal("CSS", {supports: () => false});
		const {panel} = setup("width", ["0px", "320px"]);
		slidePanel(panel, "left")();
		expect(slides).toEqual([]);
		expect(panel.style.cssText).toBe("");
	});
});
