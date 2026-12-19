import type Collection from "ol/Collection";
import type Feature from "ol/Feature";
import Interaction from "ol/interaction/Interaction";

import {describe, expect, it, vi} from "vitest";

import {createMapsightStore} from "@/index";
import {removeKey, set, unset} from "@/lib/base/actions";
import type {BaseController} from "@/lib/base/controller";
import type {FutureFlags} from "@/lib/base/future";
import {FeatureSelectionsController} from "@/lib/feature-selections/controller";
import {setData} from "@/lib/feature-sources/actions";
import {FeatureSourcesController} from "@/lib/feature-sources/controller";
import {MapController} from "@/lib/map/controller";
import TranslateInteraction from "@/lib/map/lib/TranslateInteraction";
import {ProjectionsController} from "@/lib/projections/controller";
import {type Definition, di} from "@/ol-proxy";
import TranslateInteractionDefinition from "@/ol-proxy/definitions/interaction/TranslateInteraction";
import VectorFeatureSourceDefinition from "@/ol-proxy/definitions/source/VectorFeatureSource";

class TestInteraction extends Interaction {
	readonly label: string;

	constructor(options: {label?: string} = {}) {
		super({});
		this.label = options.label ?? "default";
	}
}

const TEST_INTERACTION_TYPE = "WithInteractionsTestInteraction";

di.injectDefinitions([
	{
		type: TEST_INTERACTION_TYPE,
		Constructor: TestInteraction,
		optionMap: {},
		initialOptionMap: {
			label: true,
		},
	} satisfies Definition<typeof TestInteraction>,
	TranslateInteractionDefinition as unknown as Definition,
	VectorFeatureSourceDefinition,
]);

function createMapWithInteractions(
	initialInteractions: Record<string, unknown>,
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
				interactions: initialInteractions,
			},
		},
		null,
		{future},
	);

	const map = mapController.getMap();
	if (!map) {
		throw new Error("Map was not created");
	}

	const getTestInteractionLabels = () =>
		map
			.getInteractions()
			.getArray()
			.filter(
				(item): item is TestInteraction =>
					item instanceof TestInteraction,
			)
			.map((item) => item.label);

	return {store, map, getTestInteractionLabels};
}

describe("WithInteractions", () => {
	it("removes the OpenLayers interaction when its key is deleted via removeKey", () => {
		const {store, getTestInteractionLabels} = createMapWithInteractions({
			pan: {type: TEST_INTERACTION_TYPE, options: {label: "pan"}},
			zoom: {type: TEST_INTERACTION_TYPE, options: {label: "zoom"}},
		});

		expect(getTestInteractionLabels()).toEqual(["pan", "zoom"]);

		store.dispatch(removeKey(["map", "interactions", "pan"]));

		expect(getTestInteractionLabels()).toEqual(["zoom"]);

		// Re-adding the same key works cleanly.
		store.dispatch(
			set(["map", "interactions", "pan"], {
				type: TEST_INTERACTION_TYPE,
				options: {label: "pan-v2"},
			}),
		);
		expect(getTestInteractionLabels()).toEqual(["zoom", "pan-v2"]);
	});

	it("removes the OpenLayers interaction when its key is deleted via unset with v15_unsetRemovesKey", () => {
		const {store, getTestInteractionLabels} = createMapWithInteractions(
			{
				pan: {type: TEST_INTERACTION_TYPE, options: {label: "pan"}},
				zoom: {type: TEST_INTERACTION_TYPE, options: {label: "zoom"}},
			},
			{v15_unsetRemovesKey: true},
		);

		expect(getTestInteractionLabels()).toEqual(["pan", "zoom"]);

		store.dispatch(unset(["map", "interactions", "pan"]));

		expect(getTestInteractionLabels()).toEqual(["zoom"]);
	});

	it("removes the OpenLayers interaction when its value is unset to undefined", () => {
		const {store, getTestInteractionLabels} = createMapWithInteractions({
			pan: {type: TEST_INTERACTION_TYPE, options: {label: "pan"}},
			zoom: {type: TEST_INTERACTION_TYPE, options: {label: "zoom"}},
		});

		expect(getTestInteractionLabels()).toEqual(["pan", "zoom"]);

		store.dispatch(unset(["map", "interactions", "zoom"]));

		expect(getTestInteractionLabels()).toEqual(["pan"]);
	});

	it("detaches and disposes owned VectorFeatureSource when removing a TranslateInteraction", () => {
		const mapController = new MapController("map");
		const controllers = {
			projections: new ProjectionsController("projections"),
			map: mapController,
			featureSources: new FeatureSourcesController("featureSources"),
			featureSelections: new FeatureSelectionsController(
				"featureSelections",
			),
		};

		const store = createMapsightStore(
			controllers as unknown as Record<string, BaseController>,
			{},
			{
				map: {
					view: {center: [0, 0], zoom: 5},
					size: [200, 200],
					layers: {},
					interactions: {
						translate: {
							type: "TranslateInteraction",
							options: {
								source: {
									type: "VectorFeatureSource",
									options: {
										featureSourceId: "pois",
										featureSourcesControllerName:
											"featureSources",
										featureSelectionsControllerName:
											"featureSelections",
										canCluster: false,
										canAnimate: false,
									},
								},
							},
						},
					},
				},
				featureSources: {
					pois: {
						type: "local",
						data: null,
						lastUpdate: null,
						lastActionType: null,
					},
				},
				featureSelections: {},
			},
		);

		const map = mapController.getMap();
		if (!map) {
			throw new Error("Map was not created");
		}

		const translateInteraction = map
			.getInteractions()
			.getArray()
			.find(
				(item): item is TranslateInteraction =>
					item instanceof TranslateInteraction,
			);
		expect(translateInteraction).toBeDefined();
		if (!translateInteraction) {
			throw new Error("TranslateInteraction was not added to map");
		}

		const ownedSource = translateInteraction.getSource();
		expect(ownedSource).not.toBeNull();
		if (!ownedSource) {
			throw new Error("TranslateInteraction source was not attached");
		}

		const featureCollection = (
			translateInteraction as unknown as {
				_featureCollection: Collection<Feature>;
			}
		)._featureCollection;

		store.dispatch(
			setData("featureSources", "pois", {
				type: "FeatureCollection",
				features: [
					{
						id: "f-1",
						type: "Feature",
						properties: {},
						geometry: {type: "Point", coordinates: [0, 0]},
					},
					{
						id: "f-2",
						type: "Feature",
						properties: {},
						geometry: {type: "Point", coordinates: [1, 1]},
					},
				],
			}),
		);
		expect(featureCollection.getLength()).toBe(2);

		const refreshSpy = vi.spyOn(ownedSource, "refresh");
		const disposeSpy = vi.spyOn(ownedSource, "dispose");

		store.dispatch(removeKey(["map", "interactions", "translate"]));

		expect(map.getInteractions().getLength()).toBe(0);
		expect(translateInteraction.getSource()).toBeNull();
		expect(disposeSpy).toHaveBeenCalledTimes(1);
		expect(featureCollection.getLength()).toBe(0);

		// Subsequent Redux source updates must not repopulate the removed interaction or refresh the disposed source.
		store.dispatch(
			setData("featureSources", "pois", {
				type: "FeatureCollection",
				features: [
					{
						id: "f-3",
						type: "Feature",
						properties: {},
						geometry: {type: "Point", coordinates: [2, 2]},
					},
				],
			}),
		);
		expect(refreshSpy).not.toHaveBeenCalled();
		expect(featureCollection.getLength()).toBe(0);
	});
});
