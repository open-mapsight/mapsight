import Control from "ol/control/Control";

import {describe, expect, it} from "vitest";

import {createMapsightStore} from "@/index";
import {removeKey, set, unset} from "@/lib/base/actions";
import type {BaseController} from "@/lib/base/controller";
import type {FutureFlags} from "@/lib/base/future";
import {MapController} from "@/lib/map/controller";
import {ProjectionsController} from "@/lib/projections/controller";
import {type Definition, di} from "@/ol-proxy";

class TestControl extends Control {
	readonly label: string;

	constructor(options: {label?: string} = {}) {
		super({element: document.createElement("div")});
		this.label = options.label ?? "default";
	}
}

const TEST_CONTROL_TYPE = "WithControlsTestControl";

di.injectDefinitions([
	{
		type: TEST_CONTROL_TYPE,
		Constructor: TestControl,
		optionMap: {},
		initialOptionMap: {
			label: true,
		},
	} satisfies Definition<typeof TestControl>,
]);

function createMapWithControls(
	initialControls: Record<string, unknown>,
	future?: FutureFlags,
) {
	const mapController = new MapController("map");
	const controllers = {
		projections: new ProjectionsController("projections"),
		map: mapController,
	};

	const store = createMapsightStore(
		controllers as unknown as Record<string, BaseController>,
		{},
		{
			map: {
				view: {center: [0, 0], zoom: 5},
				size: [200, 200],
				layers: {},
				controls: initialControls,
			},
		},
		null,
		{future},
	);

	const map = mapController.getMap();
	if (!map) {
		throw new Error("Map was not created");
	}

	const getTestControlLabels = () =>
		map
			.getControls()
			.getArray()
			.filter((item): item is TestControl => item instanceof TestControl)
			.map((item) => item.label);

	return {store, map, getTestControlLabels};
}

describe("WithControls", () => {
	it("removes the OpenLayers control when its key is deleted via removeKey", () => {
		const {store, getTestControlLabels} = createMapWithControls({
			scale: {type: TEST_CONTROL_TYPE, options: {label: "scale"}},
			zoom: {type: TEST_CONTROL_TYPE, options: {label: "zoom"}},
		});

		expect(getTestControlLabels()).toEqual(["scale", "zoom"]);

		store.dispatch(removeKey(["map", "controls", "scale"]));

		expect(getTestControlLabels()).toEqual(["zoom"]);

		// Re-adding the same key works cleanly.
		store.dispatch(
			set(["map", "controls", "scale"], {
				type: TEST_CONTROL_TYPE,
				options: {label: "scale-v2"},
			}),
		);
		expect(getTestControlLabels()).toEqual(["zoom", "scale-v2"]);
	});

	it("removes the OpenLayers control when its key is deleted via unset with v15_unsetRemovesKey", () => {
		const {store, getTestControlLabels} = createMapWithControls(
			{
				scale: {type: TEST_CONTROL_TYPE, options: {label: "scale"}},
				zoom: {type: TEST_CONTROL_TYPE, options: {label: "zoom"}},
			},
			{v15_unsetRemovesKey: true},
		);

		expect(getTestControlLabels()).toEqual(["scale", "zoom"]);

		store.dispatch(unset(["map", "controls", "scale"]));

		expect(getTestControlLabels()).toEqual(["zoom"]);
	});

	it("removes the OpenLayers control when its value is unset to undefined", () => {
		const {store, getTestControlLabels} = createMapWithControls({
			scale: {type: TEST_CONTROL_TYPE, options: {label: "scale"}},
			zoom: {type: TEST_CONTROL_TYPE, options: {label: "zoom"}},
		});

		expect(getTestControlLabels()).toEqual(["scale", "zoom"]);

		store.dispatch(unset(["map", "controls", "zoom"]));

		expect(getTestControlLabels()).toEqual(["scale"]);
	});
});
