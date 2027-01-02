import type {MapsightUiFeature} from "../types";
import getFeatureProperty from "./get-feature-property";

export interface MapsightUiListGroup {
	name: string;
	features: MapsightUiFeature[];
}

function createGroup(name: string): MapsightUiListGroup {
	return {name, features: []};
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
	const defaultGroup = createGroup("");
	const groupsByName = new Map<string, MapsightUiListGroup>();

	for (const feature of features) {
		const featureGroupName = getFeatureProperty(feature, "group") as string;

		if (!featureGroupName) {
			defaultGroup.features.push(feature);
		} else {
			let group = groupsByName.get(featureGroupName);
			if (!group) {
				group = createGroup(featureGroupName);
				groupsByName.set(featureGroupName, group);
			}
			group.features.push(feature);
		}
	}

	// reset if no groups found in data
	// TODO discuss with paul, if we should show an empty header for the group without name and
	//  if to show that even if there's no other group
	if (groupsByName.size === 0) {
		return [];
	}

	const groups: MapsightUiListGroup[] = [];
	if (defaultGroup.features.length > 0) {
		groups.push(defaultGroup);
	}
	for (const group of groupsByName.values()) {
		groups.push(group);
	}

	return sortListGroups(groups);
}
