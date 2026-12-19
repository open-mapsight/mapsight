import VectorLayer from "ol/layer/Vector";

import {describe, expect, it} from "vitest";

import type {BaseController} from "@/lib/base/controller";
import type {MapState} from "@/lib/map/types";

import {
	getControllerForLayer,
	getGroupForLayer,
	getIdForLayer,
	tagLayer,
} from "./tagLayer";

describe("tagLayer", () => {
	it("returns undefined for all tag accessors on an untagged layer", () => {
		const layer = new VectorLayer();

		expect(getIdForLayer(layer)).toBeUndefined();
		expect(getGroupForLayer(layer)).toBeUndefined();
		expect(getControllerForLayer(layer)).toBeUndefined();
	});

	it("stores and reads controller, id, and optional group tags", () => {
		const layer = new VectorLayer();
		const controller = {name: "map"} as unknown as BaseController<MapState>;

		tagLayer(layer, controller, "roads", "overlays");

		expect(getControllerForLayer(layer)).toBe(controller);
		expect(getIdForLayer(layer)).toBe("roads");
		expect(getGroupForLayer(layer)).toBe("overlays");
	});

	it("defaults group to undefined when omitted", () => {
		const layer = new VectorLayer();
		const controller = {name: "map"} as unknown as BaseController<MapState>;

		tagLayer(layer, controller, "basemap");

		expect(getControllerForLayer(layer)).toBe(controller);
		expect(getIdForLayer(layer)).toBe("basemap");
		expect(getGroupForLayer(layer)).toBeUndefined();
	});

	it("overwrites existing tags when re-tagging the same layer", () => {
		const layer = new VectorLayer();
		const firstController = {
			name: "map-a",
		} as unknown as BaseController<MapState>;
		const secondController = {
			name: "map-b",
		} as unknown as BaseController<MapState>;

		tagLayer(layer, firstController, "layer-a", "group-a");
		tagLayer(layer, secondController, "layer-b");

		expect(getControllerForLayer(layer)).toBe(secondController);
		expect(getIdForLayer(layer)).toBe("layer-b");
		expect(getGroupForLayer(layer)).toBeUndefined();
	});

	it("does not mutate own properties on the layer instance", () => {
		const layer = new VectorLayer();
		const controller = {name: "map"} as unknown as BaseController<MapState>;
		const ownNamesBefore = Object.getOwnPropertyNames(layer);
		const ownSymbolsBefore = Object.getOwnPropertySymbols(layer);

		tagLayer(layer, controller, "pois", "markers");

		expect(Object.getOwnPropertyNames(layer)).toEqual(ownNamesBefore);
		expect(Object.getOwnPropertySymbols(layer)).toEqual(ownSymbolsBefore);
	});
});
