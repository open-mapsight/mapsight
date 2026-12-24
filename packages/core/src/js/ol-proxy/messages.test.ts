import TileLayer from "ol/layer/Tile";

import {afterEach, expect, it, vi} from "vitest";

import TileLayerDefinition from "@/ol-proxy/definitions/layer/TileLayer";

import DependencyManager from "./DependencyManager";
import {di, updateProxyObject} from "./index";

const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
const error = vi.spyOn(console, "error").mockImplementation(() => {});

afterEach(() => {
	warn.mockClear();
	error.mockClear();
	vi.unstubAllEnvs();
});

const create = (type: string, options = {}, types = di) => {
	const layers: object[] = [];
	updateProxyObject({
		di: types,
		newDefinition: {type, options},
		adder: (layer) => layers.push(layer),
	});
	return layers;
};

it("names the option that a type does not support, once", () => {
	vi.stubEnv("NODE_ENV", "development");
	for (const _ of [1, 2]) {
		expect(create("TileLayer", {visble: false, opacity: 0.5})).toEqual([
			expect.any(TileLayer),
		]);
	}
	expect(warn.mock.calls).toEqual([
		[
			'[mapsight] TileLayer does not support the option "visble", so it has no effect. Did you mean "visible"?',
		],
	]);
});

it("ignores the overlay layer, which gets the options of another layer", () => {
	vi.stubEnv("NODE_ENV", "development");
	expect(create("VectorOverlayLayer", {webglStyle: {}})).toHaveLength(1);
	expect(warn).not.toHaveBeenCalled();
});

it("does not warn about options in production", () => {
	vi.stubEnv("NODE_ENV", "production");
	create("TileLayer", {opacty: 0.5});
	expect(warn).not.toHaveBeenCalled();
});

it("keeps the production error for unregistered types", () => {
	vi.stubEnv("NODE_ENV", "production");
	expect(create("TielLayer")).toEqual([]);
	expect(error).toHaveBeenCalledWith(
		"ol-proxy: Cannot update proxy object. Dependency unknown/not injected: TielLayer.",
	);
});

it("suggests the right name of an unknown type", () => {
	vi.stubEnv("NODE_ENV", "development");
	expect(create("TielLayer")).toEqual([]);
	expect(error.mock.calls).toEqual([
		['[mapsight] Unknown type "TielLayer". Did you mean "TileLayer"?'],
	]);
});

it("explains how to register types if there are none", () => {
	vi.stubEnv("NODE_ENV", "development");
	create("TileLayer", {}, new DependencyManager());
	expect(error.mock.calls[0]?.[0]).toContain("createDefaultPlugins()");

	const types = new DependencyManager();
	types.injectDefinitions([TileLayerDefinition]);
	error.mockClear();
	expect(create("TileLayer", {}, types)).toHaveLength(1);
	expect(error).not.toHaveBeenCalled();
});
