import {describe, expect, it} from "vitest";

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

describe("countMatchingFeaturesPerTag", () => {
	it("counts all features per tag without a choice", () => {
		expect(countMatchingFeaturesPerTag(places)).toEqual({
			Kind: {Library: 2, Museum: 2, Archive: 1},
			Extras: {"Wi-Fi": 2, "Step-free": 2},
		});
	});

	it("keeps the counts of alternatives in the group of a chosen tag", () => {
		const counts = countMatchingFeaturesPerTag(places, {
			Kind: {Library: true},
		});
		expect(counts.Kind).toEqual({Library: 2, Museum: 2, Archive: 1});
		expect(counts.Extras).toEqual({"Wi-Fi": 2, "Step-free": 1});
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
			for (const [group, tags] of Object.entries(counts)) {
				for (const [tag, count] of Object.entries(tags)) {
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
					expect(count, `${group}: ${tag}`).toBe(next.length);
				}
			}
		},
	);
});
