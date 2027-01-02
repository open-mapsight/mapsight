import {TAG_FILTER, TIME_FILTER} from "../../config/constants/controllers";

/** What the filters of the list and the map consist of in the state. */
export const TAG_FILTER_PATHS = [
	[TAG_FILTER, "visibleTags"],
	[TAG_FILTER, "visibleTagGroups"],
];
export const LIST_QUERY_PATHS = [["app", "listQuery"]];
export const TIME_RANGE_PATHS = [
	[TIME_FILTER, "options", "fromDate"],
	[TIME_FILTER, "options", "toDate"],
];
