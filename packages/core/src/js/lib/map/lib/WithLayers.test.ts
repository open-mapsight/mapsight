import {describe, expect, it} from "vitest";

import {ACTION_NOOP, ACTION_SET} from "@/lib/base/reducer";
import {MapController} from "@/lib/map/controller";
import {HeadlessMapController} from "@/lib/map/headless-controller";
import type {LayerState, MapState} from "@/lib/map/types";

import WithLayers from "./WithLayers";

function tileLayer(
	visible: boolean,
	metaData: LayerState["metaData"] = {},
): LayerState {
	return {
		type: "TileLayer",
		metaData,
		options: {visible},
	};
}

function mapState(layers: Record<string, LayerState>): MapState {
	return {
		layers,
		size: [0, 0],
	};
}

describe("WithLayers dependent visibility", () => {
	const controller = new WithLayers("map");

	it("derives visibleWhenLayerIds after the action is applied", () => {
		const before = mapState({
			base: tileLayer(true, {isBaseLayer: true}),
			theme: tileLayer(true),
			companion: tileLayer(false, {
				visibleWhenLayerIds: ["base", "theme"],
			}),
		});

		const afterShow = controller.reduce(before, {type: ACTION_NOOP});
		expect(afterShow.layers.companion?.options?.visible).toBe(true);

		const afterHideTheme = controller.reduce(afterShow, {
			type: ACTION_SET,
			path: ["layers", "theme", "options", "visible"],
			value: false,
		});
		expect(afterHideTheme.layers.theme?.options?.visible).toBe(false);
		expect(afterHideTheme.layers.companion?.options?.visible).toBe(false);
	});

	it("is applied on MapController so store reduces derive visibility", () => {
		const controller = new MapController("map");
		const next = controller.reduce(
			mapState({
				base: tileLayer(true),
				theme: tileLayer(true),
				companion: tileLayer(false, {
					visibleWhenLayerIds: ["base", "theme"],
				}),
			}),
			{type: ACTION_NOOP},
		);
		expect(next.layers.companion?.options?.visible).toBe(true);
	});
});

describe.each([MapController, HeadlessMapController])(
	"%s layer visibility",
	(Controller) => {
		it("switches base layers and resolves reversed dependencies in one pass", () => {
			const controller = new Controller("map");
			const before = mapState({
				captions: tileLayer(true, {visibleWhenLayerIds: ["labels"]}),
				labels: tileLayer(true, {visibleWhenLayerIds: ["day"]}),
				day: tileLayer(true, {isBaseLayer: true}),
				night: tileLayer(false, {isBaseLayer: true}),
				places: tileLayer(true),
			});
			const after = controller.reduce(before, {
				type: ACTION_SET,
				path: ["layers", "night", "options", "visible"],
				value: true,
			});
			expect(
				Object.values(after.layers).map(
					(layer) => layer.options?.visible,
				),
			).toEqual([false, false, false, true, true]);
			expect(after.layers.places).toBe(before.layers.places);
			expect(before.layers.day?.options?.visible).toBe(true);
		});
		it("disables cyclic dependencies and respects implicit visibility", () => {
			const controller = new Controller("map");
			const after = controller.reduce(
				mapState({
					a: tileLayer(true, {visibleWhenLayerIds: ["b"]}),
					b: tileLayer(true, {visibleWhenLayerIds: ["a"]}),
					tiles: {type: "TileLayer"},
					key: tileLayer(false, {visibleWhenLayerIds: ["tiles"]}),
				}),
				{type: ACTION_NOOP},
			);
			expect(after.layers.a?.options?.visible).toBe(false);
			expect(after.layers.b?.options?.visible).toBe(false);
			expect(after.layers.key?.options?.visible).toBe(true);
		});
	},
);
