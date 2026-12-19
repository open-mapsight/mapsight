import type Collection from "ol/Collection";
import Feature from "ol/Feature";
import Point from "ol/geom/Point";

import {describe, expect, it} from "vitest";

import ModifyInteraction from "./ModifyInteraction";

function getFeatureCollection(
	interaction: ModifyInteraction,
): Collection<Feature> {
	return (interaction as unknown as {_featureCollection: Collection<Feature>})
		._featureCollection;
}

describe("ModifyInteraction", () => {
	it("removeAllFeatures removes all features and emits remove events for each", () => {
		const interaction = new ModifyInteraction({});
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
});
