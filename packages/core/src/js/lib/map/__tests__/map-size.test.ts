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

		const release = mapController.holdSize([500, 400], "right");
		for (const width of [380, 340, 320, 300]) {
			resizeContainer(width, 400);
		}
		expect(map.getSize()).toEqual([500, 400]);
		expect(layers.style.width).toBe("500px");
		expect(layers.style.left).toBe("100%");
		expect(layers.style.marginLeft).toBe("-500px");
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

	it.each([
		["right", [300, 400], [0, 40]],
		["left", [300, 400], [100, 40]],
		["top", [400, 300], [100, 40]],
		["bottom", [400, 300], [100, -60]],
	] as const)(
		"keeps the map in place at the %s edge",
		(anchor, [width, height], pixel) => {
			const {map, mapController, resizeContainer, view} = setup();
			const center = view.getCenter()!;
			const place = map.getCoordinateFromPixel([100, 40]);

			const open = mapController.holdSize([400, 400], anchor);
			resizeContainer(width, height);
			open();
			expect(roundedPixel(map, place)).toEqual(pixel);

			const close = mapController.holdSize([400, 400], anchor);
			resizeContainer(400, 400);
			close();
			expect(view.getCenter()![0]).toBeCloseTo(center[0]!);
			expect(view.getCenter()![1]).toBeCloseTo(center[1]!);
		},
	);

	it("follows the rotation of the view", () => {
		const {map, mapController, resizeContainer, view} = setup();
		view.setRotation(Math.PI / 3);
		map.renderSync();
		const place = map.getCoordinateFromPixel([100, 40]);

		const release = mapController.holdSize([400, 400], "top");
		resizeContainer(400, 200);
		release();
		expect(roundedPixel(map, place)).toEqual([100, 40]);
	});

	it("starts a requested animation after the hold", () => {
		const {map, mapController, view} = setup();
		const release = mapController.holdSize([400, 400], "top");
		mapController.animate({center: [1000, 2000], duration: 900});
		map.renderSync();
		expect(view.getAnimating()).toBe(false);

		// The size stays the same: the release requests the frame.
		release();
		map.renderSync();
		expect(view.getAnimating()).toBe(true);
	});

	it("follows the container while the view is animating", () => {
		const {map, mapController, resizeContainer, view} = setup();
		view.animate({rotation: 1, duration: 1000});

		const release = mapController.holdSize([500, 400], "right");
		expect(map.getSize()).toEqual([400, 400]);
		resizeContainer(300, 400);
		expect(map.getSize()).toEqual([300, 400]);
		release();
		expect(view.getAnimating()).toBe(true);
	});

	it("ends an earlier hold when the view is animating", () => {
		const {map, mapController, view} = setup();
		mapController.holdSize([500, 400], "right");
		view.animate({rotation: 1, duration: 1000});

		mapController.holdSize([500, 400], "right");
		expect(map.getSize()).toEqual([400, 400]);
	});

	it("lets a later hold replace the current one", () => {
		const {map, mapController, resizeContainer} = setup();
		const first = mapController.holdSize([400, 400], "right");
		const second = mapController.holdSize([500, 400], "right");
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
		mapController.holdSize([500, 400], "right")();
		expect(map.getSize()).toEqual(size);
	});
});
