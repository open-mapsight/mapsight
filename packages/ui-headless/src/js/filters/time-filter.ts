import {z} from "zod";

import type {FilterFunction} from "@mapsight/core/lib/filter/types";

import {unreachable} from "../helpers/unreachable";

export const timeFilterConfigSchema = z.looseObject({
	options: z
		.looseObject({
			fromDate: z.string().optional(),
			toDate: z.string().optional(),
			allowEmpty: z.boolean().optional(),
		})
		.optional(),
});

export type TimeFilterState = z.infer<typeof timeFilterConfigSchema>;

/** `when` sits on the feature itself, not in `properties`. */
type TimedFeature = {when?: {start?: string; end?: string}};

// TODO: document/collect magic property names
export interface FeatureWithWhen {
	when?: object;
	/** start datetime in ISO 8601 (Y-m-d\TH:i:sP) */
	start: string;
	/** end datetime in ISO 8601 (Y-m-d\TH:i:sP) */
	end: string;
}

/**
 * Feature filter to filter by when property in a time range.
 * Features are expected to have a when object property with
 * start and end datetimes.
 */
const timeFilter: FilterFunction = (features, filterState) => {
	const filterOptions =
		typeof filterState === "object" && filterState !== null
			? (filterState as TimeFilterState).options
			: undefined;
	if (!filterOptions) {
		return features;
	}

	const {fromDate, toDate, allowEmpty = false} = filterOptions;
	if (!allowEmpty && !fromDate && !toDate) {
		return features;
	}

	// TODO: document/collect magic property names (here: when.start, when.end)
	// ISO 8601 strings, compared as strings like `fromDate` / `toDate`.
	const lowerBound = fromDate || new Date().toISOString();
	const isInRange = toDate
		? ({when}: TimedFeature) =>
				!!when?.start &&
				!!when.end &&
				when.start <= toDate &&
				when.end >= lowerBound
		: fromDate
			? ({when}: TimedFeature) => !!when?.end && when.end >= fromDate
			: unreachable();

	return features.filter((feature) => isInRange(feature as TimedFeature));
};

export default timeFilter;
