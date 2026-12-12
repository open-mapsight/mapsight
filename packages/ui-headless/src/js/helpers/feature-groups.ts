import type {MapsightUiFeature} from "../types";
import getFeatureProperty from "./get-feature-property";

export interface MapsightUiListGroup {
	name: string;
	features: MapsightUiFeature[];
}

function createGroup(name: string): MapsightUiListGroup {
	return {name, features: []};
}

function findGroup(
	groups: MapsightUiListGroup[],
	name: string,
): undefined | MapsightUiListGroup {
	return groups.find((g) => g.name === name);
}

/** Leading digits (`1) Parkhäuser`) pin section order; other names keep first-seen order. */
function listGroupRank(name: string): number {
	const match = /^(\d+)/.exec(name);
	return match ? Number(match[1]) : Number.POSITIVE_INFINITY;
}

function sortListGroups(groups: MapsightUiListGroup[]): MapsightUiListGroup[] {
	return groups
		.map((group, index) => ({group, index}))
		.sort((a, b) => {
			const rankA = listGroupRank(a.group.name);
			const rankB = listGroupRank(b.group.name);
			// Compare ranks first: Infinity - Infinity is NaN, so two
			// unnumbered groups must not subtract.
			if (rankA !== rankB) {
				return rankA - rankB;
			}
			return a.index - b.index;
		})
		.map(({group}) => group);
}

/**
 * Group list features by their `group` property, ordering numbered prefixes first.
 * Returns an empty array when no feature defines a group.
 */
export function determineFeatureGroups(
	features: MapsightUiFeature[],
): MapsightUiListGroup[] {
	const groups: MapsightUiListGroup[] = [];

	const defaultGroup = createGroup("");
	groups[0] = defaultGroup;

	features.forEach((feature) => {
		const featureGroupName = getFeatureProperty(feature, "group") as string;

		if (!featureGroupName) {
			defaultGroup.features.push(feature);
		} else {
			// find group and add feature to it
			let group = findGroup(groups, featureGroupName);
			if (!group) {
				group = createGroup(featureGroupName);
				groups.push(group);
			}
			group.features.push(feature);
		}
	});

	// reset if no groups found in data
	// TODO discuss with paul, if we should show an empty header for the group without name and
	//  if to show that even if there's no other group
	if (groups.length === 1) {
		return [];
	}

	// remove default group if there are no features left
	if (!groups[0]?.features.length) {
		groups.shift();
	}

	return sortListGroups(groups);
}
