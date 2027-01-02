import {describe, expect, it} from "vitest";

import {getGroupedTagsWithCountFromFeatures} from "@mapsight/core/lib/feature-sources/selectors";

import type {MapsightUiFeature} from "../types";
import {
	countMatchingFeaturesPerTag,
	createTagFilterFunction,
} from "./tag-filter";

function place(
	id: string,
	kind: string[],
	extras: string[],
): MapsightUiFeature {
	return {
		type: "Feature",
		id,
		geometry: {type: "Point", coordinates: [0, 0]},
		properties: {
			id,
			tagGroups: {
				Kind: {tags: kind},
				Extras: {andJunction: true, tags: extras},
			},
		},
	};
}

const places = [
	place("a", ["Library"], ["Wi-Fi", "Step-free"]),
	place("b", ["Library"], ["Wi-Fi"]),
	place("c", ["Museum"], ["Step-free"]),
	place("d", ["Museum", "Archive"], []),
];

type Choice = Record<string, Record<string, boolean>>;

function filtered(visibleTags: Choice, visibleTagGroups = {}) {
	return createTagFilterFunction()(
		places,
		{
			visibleTags: {places: visibleTags},
			visibleTagGroups: {places: visibleTagGroups},
		},
		"places",
	) as MapsightUiFeature[];
}

describe("createTagFilterFunction", () => {
	it.each(["constructor", "toString", "__proto__"])(
		"finds no feature for the unknown group %s",
		(group) => {
			const tags = Object.fromEntries([[group, {any: true}]]);
			const groups = Object.fromEntries([[group, true]]);
			expect(filtered(tags)).toEqual([]);
			expect(filtered({}, groups)).toEqual([]);
		},
	);
});

describe("countMatchingFeaturesPerTag", () => {
	it("counts all features per tag without a choice", () => {
		expect(countMatchingFeaturesPerTag(places)).toEqual(
			getGroupedTagsWithCountFromFeatures(places),
		);
	});

	it.each(["constructor", "toString", "__proto__"])(
		"counts a group and a tag called %s",
		(name) => {
			const named = (tags: string[]) => ({
				...places[0]!,
				properties: {
					id: "named",
					tagGroups: Object.fromEntries([[name, {tags}]]),
				},
			});
			const choice = Object.fromEntries([
				[name, Object.fromEntries([[name, true]])],
			]);
			const entries = (features: MapsightUiFeature[]) =>
				Object.entries(countMatchingFeaturesPerTag(features, choice));

			expect(entries(places)).toEqual([]);
			expect(entries([named([name, "x"]), named(["x"])])).toEqual([
				[
					name,
					{
						count: 2,
						tags: Object.fromEntries([
							[name, 1],
							["x", 2],
						]),
					},
				],
			]);
		},
	);

	it("keeps the counts of alternatives in the group of a chosen tag", () => {
		const counts = countMatchingFeaturesPerTag(places, {
			Kind: {Library: true},
		});
		expect(counts.Kind?.tags).toEqual({Library: 2, Museum: 2, Archive: 1});
		expect(counts.Extras?.tags).toEqual({"Wi-Fi": 2, "Step-free": 1});
	});

	it("leaves out tags that lead to no feature", () => {
		const counts = countMatchingFeaturesPerTag(places, {
			Extras: {"Wi-Fi": true},
		});
		expect(counts.Kind?.tags).toEqual({Library: 2});
	});

	it.each<[string, Choice, Record<string, boolean>]>([
		["no choice", {}, {}],
		["one alternative", {Kind: {Museum: true}}, {}],
		["one of the tags that must all match", {Extras: {"Wi-Fi": true}}, {}],
		[
			"both kinds of group",
			{Kind: {Library: true}, Extras: {"Step-free": true}},
			{},
		],
		["a tag that is not chosen any more", {Kind: {Library: false}}, {}],
		["a chosen group", {}, {Extras: true}],
	])(
		"matches what the filter leaves for the next tag with %s",
		(_name, visibleTags, visibleTagGroups) => {
			const counts = countMatchingFeaturesPerTag(
				places,
				visibleTags,
				visibleTagGroups,
			);
			for (const [group, {tags}] of Object.entries(
				getGroupedTagsWithCountFromFeatures(places),
			)) {
				for (const tag of Object.keys(tags)) {
					const next = filtered(
						{
							...visibleTags,
							[group]: {...visibleTags[group], [tag]: true},
						},
						visibleTagGroups,
					).filter((feature) =>
						feature.properties.tagGroups?.[group]?.tags.includes(
							tag,
						),
					);
					expect(
						counts[group]?.tags[tag] ?? 0,
						`${group}: ${tag}`,
					).toBe(next.length);
				}
			}
		},
	);
});
