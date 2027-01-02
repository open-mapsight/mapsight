import assert from "node:assert/strict";
import {describe, it} from "node:test";

import {analyzeMapsightVectorStyle} from "@mapsight/vector-style-compiler";
import explainFeatureStyle from "@mapsight/vector-style-compiler/explainFeatureStyle";

import {groupOfStyles} from "./styleGroups.ts";

const groups = (base: string, label: string, styleCount: number) =>
	groupOfStyles(
		explainFeatureStyle(
			{geometryType: "LineString"},
			null,
			analyzeMapsightVectorStyle(
				`* { stroke-width: 1; ${base} } .label { stroke-width: 2; ${label} }`,
			),
		),
		styleCount,
	);

describe("groupOfStyles", () => {
	it("gives each group its style", () => {
		assert.deepEqual(groups("", "", 2), ["default", "label"]);
	});

	it("skips groups that are not displayed", () => {
		assert.deepEqual(groups("display: none;", "", 1), ["label"]);
		assert.deepEqual(groups("display: none;", "display: none;", 0), []);
	});

	it("gives a group with derived geometries all remaining styles", () => {
		const vertices = "geometry: vertices;";
		assert.deepEqual(groups("", vertices, 3), [
			"default",
			"label",
			"label",
		]);
		assert.deepEqual(groups(vertices, "", 3), [
			"default",
			"default",
			"label",
		]);
		assert.deepEqual(groups("", vertices, 1), ["default"]);
	});

	it("gives no names if the styles can belong to several groups", () => {
		const vertices = "geometry: vertices;";
		assert.deepEqual(groups(vertices, vertices, 2), [null, null]);
		assert.deepEqual(groups("", "", 3), [null, null, null]);
		assert.deepEqual(groups("", "", 1), [null]);
	});
});
