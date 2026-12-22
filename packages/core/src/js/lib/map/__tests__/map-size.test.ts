import {afterEach, describe, expect, it, vi} from "vitest";

import {createHighlightTestMap} from "@/test/create-highlight-test-map";

const cleanup: Array<() => void> = [];
afterEach(() => {
	cleanup.splice(0).forEach((fn) => fn());
});

/** A mounted 400 × 400 map whose container can be resized. */
function setup() {
	const {map, mapController, target} = createHighlightTestMap();
	cleanup.push(() => {
		map.dispose();
		target.remove();
	});
	target.style.border = "0px solid";
	target.style.padding = "0px";
	const container = [400, 400];
	Object.defineProperty(target, "offsetWidth", {get: () => container[0]});
	Object.defineProperty(target, "offsetHeight", {get: () => container[1]});
	const resizeContainer = (width: number, height: number) => {
		container[0] = width;
		container[1] = height;
		// What OpenLayers' resize observer does.
		map.updateSize();
	};
	map.renderSync();
	return {map, mapController, resizeContainer, view: map.getView()};
}

function roundedPixel(
	map: ReturnType<typeof setup>["map"],
	coordinate: number[],
) {
	return map.getPixelFromCoordinate(coordinate).map(Math.round);
}

describe("map size", () => {
	it("draws a resize at once instead of in the next frame", () => {
		const {map, resizeContainer} = setup();
		const rendered = vi.fn();
		map.on("postrender", rendered);

		resizeContainer(300, 400);

		expect(map.getSize()).toEqual([300, 400]);
		expect(rendered).toHaveBeenCalledOnce();
	});

	it("draws once while the size is held and once on release", () => {
		const {map, mapController, resizeContainer} = setup();
		const layers = map
			.getViewport()!
			.querySelector<HTMLElement>(".ol-layers")!;
		const rendered = vi.fn();
		map.on("postrender", rendered);

		const release = mapController.holdSize([500, 400]);
		for (const width of [380, 340, 320, 300]) {
			resizeContainer(width, 400);
		}
		expect(map.getSize()).toEqual([500, 400]);
		expect(layers.style.width).toBe("500px");
		expect(layers.style.left).toBe("50%");
		expect(layers.style.marginLeft).toBe("-250px");
		expect(rendered).toHaveBeenCalledOnce();

		release();
		expect(map.getSize()).toEqual([300, 400]);
		expect(layers.style.width).toBe("100%");
		expect(layers.style.left).toBe("");
		expect(layers.style.marginLeft).toBe("");
		expect(rendered).toHaveBeenCalledTimes(2);

		resizeContainer(350, 400);
		expect(map.getSize()).toEqual([350, 400]);
	});

	it("keeps the relative position of the anchor and restores the view", () => {
		const {map, mapController, resizeContainer, view} = setup();
		const center = view.getCenter()!;
		const place = map.getCoordinateFromPixel([100, 40]);

		const open = mapController.holdSize([400, 400], place);
		expect(view.getCenter()).toEqual(center);
		resizeContainer(400, 200);
		open();
		expect(roundedPixel(map, place)).toEqual([100, 20]);

		const close = mapController.holdSize([400, 400], place);
		resizeContainer(400, 400);
		close();
		expect(roundedPixel(map, place)).toEqual([100, 40]);
		expect(view.getCenter()![0]).toBeCloseTo(center[0]!);
		expect(view.getCenter()![1]).toBeCloseTo(center[1]!);
	});

	it("follows the rotation of the view", () => {
		const {map, mapController, resizeContainer, view} = setup();
		view.setRotation(Math.PI / 3);
		map.renderSync();
		const place = map.getCoordinateFromPixel([100, 40]);

		const release = mapController.holdSize([400, 400], place);
		resizeContainer(400, 200);
		release();
		expect(roundedPixel(map, place)).toEqual([100, 20]);
	});

	it("keeps the centre with an anchor outside the map", () => {
		const {map, mapController, resizeContainer, view} = setup();
		const place = map.getCoordinateFromPixel([100, -300]);
		const center = view.getCenter();

		const release = mapController.holdSize([400, 400], place);
		resizeContainer(400, 200);
		release();
		expect(view.getCenter()).toEqual(center);
	});

	it("follows the container while the view is animating", () => {
		const {map, mapController, resizeContainer, view} = setup();
		mapController.holdSize([500, 400]);
		view.animate({rotation: 1, duration: 1000});

		const release = mapController.holdSize([500, 400], [0, 0]);
		expect(map.getSize()).toEqual([400, 400]);
		resizeContainer(300, 400);
		expect(map.getSize()).toEqual([300, 400]);
		release();
		expect(view.getAnimating()).toBe(true);
	});

	it("lets a later hold replace the current one", () => {
		const {map, mapController, resizeContainer} = setup();
		const first = mapController.holdSize([400, 400]);
		const second = mapController.holdSize([500, 400]);
		resizeContainer(300, 400);

		first();
		expect(map.getSize()).toEqual([500, 400]);
		second();
		expect(map.getSize()).toEqual([300, 400]);
	});

	it("does nothing without a mounted map", () => {
		const {map, mapController} = setup();
		mapController.unmount();
		const size = map.getSize();
		mapController.holdSize([500, 400])();
		expect(map.getSize()).toEqual(size);
	});
});
