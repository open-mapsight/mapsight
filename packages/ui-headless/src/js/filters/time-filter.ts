import {z} from "zod";

import type {FilterFunction} from "@mapsight/core/lib/filter/types";
import {isDevelopment} from "@mapsight/core/lib/helpers/isDevelopment";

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

const parseTimestamp = (value: string | null | undefined): number | null => {
	if (!value) {
		return null;
	}
	const timestamp = Date.parse(value);
	return Number.isFinite(timestamp) ? timestamp : null;
};

const warnedAbout = new Set<string>();

/**
 * JavaScript reads a date-time without a zone as local time: the server and
 * each visitor would filter by, and show, different dates.
 */
function warnWithoutZone(value: string | null | undefined) {
	if (
		value &&
		!warnedAbout.has(value) &&
		/^\d{4}-\d{2}-\d{2}[T ][\d:.]+$/.test(value) &&
		isDevelopment()
	) {
		warnedAbout.add(value);
		console.warn(
			`[mapsight] The time filter date "${value}" has no time zone. Add "Z" or an offset such as "+02:00", or pass only the date.`,
		);
	}
}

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

	warnWithoutZone(fromDate);
	warnWithoutZone(toDate);

	const parsedFrom = parseTimestamp(fromDate);
	const parsedTo = parseTimestamp(toDate);
	if ((fromDate && parsedFrom === null) || (toDate && parsedTo === null)) {
		return [];
	}

	// TODO: document/collect magic property names (here: when.start, when.end)
	// Compare ISO 8601 timestamps numerically so timezone offsets (+02:00, -02:00)
	// and optional fractional seconds (Z vs .000Z) compare accurately.
	// When `allowEmpty` is true and neither bound is set, fall back to
	// filtering with `lowerBound` (now) so undated and already-ended features
	// are excluded.
	const lowerBound = parsedFrom ?? Date.now();
	const isInRange =
		parsedTo !== null
			? ({when}: TimedFeature) => {
					const start = parseTimestamp(when?.start);
					const end = parseTimestamp(when?.end);
					return (
						start !== null &&
						end !== null &&
						start <= parsedTo &&
						end >= lowerBound
					);
				}
			: ({when}: TimedFeature) => {
					const end = parseTimestamp(when?.end);
					return end !== null && end >= lowerBound;
				};

	return features.filter((feature) => isInRange(feature as TimedFeature));
};

export default timeFilter;
