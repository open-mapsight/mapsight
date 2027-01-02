import type {MapsightTrackingEvent} from "@mapsight/ui-headless/tracking";

import {trackSiteSearch} from "./piwik";

const SITE_SEARCH_CATEGORY = {
	list: "FilterList",
	// historical keyword (search was in a toolbar once)
	map: "MapsightToolbarSearch",
} as const;

/**
 * Tracking handler that forwards Mapsight tracking events to Matomo
 * (`window._paq`), with the category names Mapsight has always used.
 */
export function matomoTracking(event: MapsightTrackingEvent): void {
	switch (event.type) {
		case "search":
			trackSiteSearch(event.query, SITE_SEARCH_CATEGORY[event.source]);
			break;
	}
}
