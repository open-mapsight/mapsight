import {map as headlessMap} from "@mapsight/ui-headless/config";
import {describe, expect, it} from "vitest";

import {map} from "..";
import {MAP, PROJECTIONS} from "../constants/controllers";
import mapInteractions from "../map/interactions";

describe("map", () => {
	const view = {center: [0, 0], zoom: 3};

	it("adds the OpenLayers interactions to the renderer-neutral map slice", () => {
		const config = map({}, view);

		expect(config[MAP]).toMatchObject({
			layers: {},
			view,
			visible: false,
			moveTolerance: 2,
			interactions: mapInteractions,
		});
		expect(config[MAP].featureInteractions).toHaveProperty("mousedown");
		expect(config[PROJECTIONS]).toEqual([]);
	});

	it("leaves the interactions out of the headless map slice", () => {
		const config = headlessMap({}, view);

		expect(config[MAP]).not.toHaveProperty("interactions");
		expect(config[MAP]).not.toHaveProperty("featureInteractions");
		expect(config[MAP]).not.toHaveProperty("moveTolerance");
	});
});
