import {describe, expect, it} from "vitest";

import mapSelector from "../src/js/cssToRules/mapSelector.ts";

describe("mapSelector", () => {
	it("preserves group when preceded by a pseudo-state selector", () => {
		expect(mapSelector(":selected .myGroup")).toMatchObject({
			state: "selected",
			group: "myGroup",
		});

		expect(mapSelector("#features :selected .myGroup")).toMatchObject({
			style: "features",
			state: "selected",
			group: "myGroup",
		});
	});

	it("preserves group when followed by a pseudo-state selector", () => {
		expect(mapSelector(".myGroup :selected")).toMatchObject({
			state: "selected",
			group: "myGroup",
		});
	});

	it("keeps the first group when multiple groups are specified", () => {
		expect(mapSelector(":selected .first .second")).toMatchObject({
			state: "selected",
			group: "first",
		});
	});

	it("defaults group to 'default' when omitted", () => {
		expect(mapSelector("#features :selected")).toMatchObject({
			style: "features",
			state: "selected",
			group: "default",
		});
	});
});
