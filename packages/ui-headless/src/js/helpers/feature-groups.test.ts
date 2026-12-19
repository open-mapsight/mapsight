import {describe, expect, it} from "vitest";

import type {MapsightUiFeature} from "../types";
import {determineFeatureGroups} from "./feature-groups";

function makeFeature(id: string, group?: string): MapsightUiFeature {
	return {
		id,
		type: "Feature",
		geometry: {type: "Point", coordinates: [0, 0]},
		properties: {
			id,
			name: id,
			...(group !== undefined ? {group} : {}),
		},
	};
}

describe("determineFeatureGroups", () => {
	it("returns an empty array when no features or no named groups exist", () => {
		expect(determineFeatureGroups([])).toEqual([]);
		expect(
			determineFeatureGroups([makeFeature("a"), makeFeature("b", "")]),
		).toEqual([]);
	});

	it("orders numbered prefixes first and keeps unnumbered groups in first-seen order", () => {
		const features = [
			makeFeature("f1", "Zebra"),
			makeFeature("f2", "10) Tenth"),
			makeFeature("f3", "Alpha"),
			makeFeature("f4", "2) Second"),
			makeFeature("f5", "Zebra"),
			makeFeature("f6", "1) First"),
			makeFeature("f7", "2) Second"),
		];

		const groups = determineFeatureGroups(features);
		expect(groups.map((g) => g.name)).toEqual([
			"1) First",
			"2) Second",
			"10) Tenth",
			"Zebra",
			"Alpha",
		]);
		expect(groups.map((g) => g.features.map((f) => f.id))).toEqual([
			["f6"],
			["f4", "f7"],
			["f2"],
			["f1", "f5"],
			["f3"],
		]);
	});

	it("preserves tie-breaking order for groups with equal numeric rank", () => {
		const features = [
			makeFeature("a", "1) Beta"),
			makeFeature("b", "1) Alpha"),
		];

		const groups = determineFeatureGroups(features);
		expect(groups.map((g) => g.name)).toEqual(["1) Beta", "1) Alpha"]);
	});

	it("places ungrouped features in the empty-name default group before unnumbered named groups", () => {
		const features = [
			makeFeature("named-1", "Unnumbered"),
			makeFeature("ungrouped-1"),
			makeFeature("numbered-1", "1) Priority"),
			makeFeature("ungrouped-2", ""),
		];

		const groups = determineFeatureGroups(features);
		expect(groups.map((g) => g.name)).toEqual([
			"1) Priority",
			"",
			"Unnumbered",
		]);
		expect(groups[1]?.features.map((f) => f.id)).toEqual([
			"ungrouped-1",
			"ungrouped-2",
		]);
	});

	it("omits the default empty group when every feature has a group name", () => {
		const groups = determineFeatureGroups([
			makeFeature("a", "OnlyGroup"),
			makeFeature("b", "OnlyGroup"),
		]);

		expect(groups).toHaveLength(1);
		expect(groups[0]?.name).toBe("OnlyGroup");
		expect(groups[0]?.features.map((f) => f.id)).toEqual(["a", "b"]);
	});

	it("handles Object.prototype property names safely as group names", () => {
		const features = [
			makeFeature("a", "constructor"),
			makeFeature("b", "toString"),
			makeFeature("c", "__proto__"),
			makeFeature("d", "hasOwnProperty"),
			makeFeature("e", "toString"),
			makeFeature("f", "__proto__"),
		];

		const groups = determineFeatureGroups(features);
		expect(groups.map((g) => g.name)).toEqual([
			"constructor",
			"toString",
			"__proto__",
			"hasOwnProperty",
		]);
		expect(groups.map((g) => g.features.map((f) => f.id))).toEqual([
			["a"],
			["b", "e"],
			["c", "f"],
			["d"],
		]);
	});

	it("groups many distinct groups while preserving order and membership", () => {
		const groupCount = 1_000;
		const features: MapsightUiFeature[] = [];
		for (let i = 0; i < groupCount; i += 1) {
			features.push(makeFeature(`first-${i}`, `Group ${i}`));
		}
		for (let i = groupCount - 1; i >= 0; i -= 1) {
			features.push(makeFeature(`second-${i}`, `Group ${i}`));
		}

		const groups = determineFeatureGroups(features);
		expect(groups).toHaveLength(groupCount);
		expect(groups[0]?.name).toBe("Group 0");
		expect(groups[0]?.features.map((f) => f.id)).toEqual([
			"first-0",
			"second-0",
		]);
		expect(groups[groupCount - 1]?.name).toBe(`Group ${groupCount - 1}`);
		expect(groups[groupCount - 1]?.features.map((f) => f.id)).toEqual([
			`first-${groupCount - 1}`,
			`second-${groupCount - 1}`,
		]);
	});
});
