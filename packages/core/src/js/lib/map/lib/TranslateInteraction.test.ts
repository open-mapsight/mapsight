import type Collection from "ol/Collection";
import Feature from "ol/Feature";
import Point from "ol/geom/Point";
import VectorSource from "ol/source/Vector";
import VectorEventType from "ol/source/VectorEventType";

import {describe, expect, it} from "vitest";

import type {VectorFeatureSource} from "@/lib/map/lib/VectorFeatureSource";

import TranslateInteraction from "./TranslateInteraction";

function getFeatureCollection(
	interaction: TranslateInteraction,
): Collection<Feature> {
	return (interaction as unknown as {_featureCollection: Collection<Feature>})
		._featureCollection;
}

const sourceEventTypes = [
	VectorEventType.ADDFEATURE,
	VectorEventType.CLEAR,
	VectorEventType.REMOVEFEATURE,
];

function createSource() {
	return new VectorSource() as unknown as VectorFeatureSource;
}

function listenerCount(source: VectorFeatureSource) {
	return sourceEventTypes.reduce(
		(count, type) => count + (source.getListeners(type)?.length ?? 0),
		0,
	);
}

describe("TranslateInteraction source listeners", () => {
	it("removes its listeners when the source is swapped or unset", () => {
		const interaction = new TranslateInteraction({});
		const sourceA = createSource();
		const sourceB = createSource();

		interaction.setSource(sourceA);
		expect(listenerCount(sourceA)).toBe(sourceEventTypes.length);

		interaction.setSource(sourceB);
		expect(listenerCount(sourceA)).toBe(0);
		expect(listenerCount(sourceB)).toBe(sourceEventTypes.length);

		interaction.setSource(null);
		expect(listenerCount(sourceA)).toBe(0);
		expect(listenerCount(sourceB)).toBe(0);
	});

	it("does not stack listeners when the same source is set repeatedly", () => {
		const interaction = new TranslateInteraction({});
		const source = createSource();

		interaction.setSource(source);
		interaction.setSource(source);

		expect(listenerCount(source)).toBe(sourceEventTypes.length);
	});
});

describe("TranslateInteraction removeAllFeatures", () => {
	it("removes all features from the internal collection without skipping any", () => {
		const interaction = new TranslateInteraction({});
		const collection = getFeatureCollection(interaction);
		const features = [
			new Feature({geometry: new Point([0, 0])}),
			new Feature({geometry: new Point([1, 1])}),
			new Feature({geometry: new Point([2, 2])}),
			new Feature({geometry: new Point([3, 3])}),
		];

		for (const feature of features) {
			interaction.addFeature(feature);
		}
		expect(collection.getLength()).toBe(4);

		const removed: Array<Feature> = [];
		collection.on("remove", (event) => {
			removed.push(event.element);
		});

		interaction.removeAllFeatures();

		expect(collection.getLength()).toBe(0);
		expect(removed).toHaveLength(4);
		expect(new Set(removed)).toEqual(new Set(features));
	});

	it("clears all features when the bound source is cleared or detached", () => {
		const interaction = new TranslateInteraction({});
		const collection = getFeatureCollection(interaction);
		const source = createSource();

		source.addFeatures([
			new Feature({geometry: new Point([0, 0])}),
			new Feature({geometry: new Point([1, 1])}),
			new Feature({geometry: new Point([2, 2])}),
		]);

		interaction.setSource(source);
		expect(collection.getLength()).toBe(3);

		source.clear();
		expect(collection.getLength()).toBe(0);

		source.addFeatures([
			new Feature({geometry: new Point([4, 4])}),
			new Feature({geometry: new Point([5, 5])}),
			new Feature({geometry: new Point([6, 6])}),
		]);
		expect(collection.getLength()).toBe(3);

		interaction.setSource(null);
		expect(collection.getLength()).toBe(0);
	});
});
