import {BaseController} from "@mapsight/core/lib/base/controller";
import {FeatureSelectionsController} from "@mapsight/core/lib/feature-selections/controller";
import {FeatureSourcesController} from "@mapsight/core/lib/feature-sources/controller";
import {FilterController} from "@mapsight/core/lib/filter/controller";
import {ListController} from "@mapsight/core/lib/list/controller";
import {HeadlessMapController} from "@mapsight/core/lib/map/headless-controller";
import {UserGeolocationController} from "@mapsight/core/lib/user-geolocation/controller";

import * as c from "../config/constants/controllers";
import {createTagFilterFunction} from "../filters/tag-filter";
import timeFilter from "../filters/time-filter";

/**
 * Creates the full default Mapsight controller set without OpenLayers or browser DOM
 * dependencies, using {@link HeadlessMapController} for renderer-agnostic map state.
 */
export function createHeadlessControllers(): Record<string, BaseController> {
	return {
		[c.PROJECTIONS]: new BaseController(c.PROJECTIONS),
		[c.MAP]: new HeadlessMapController(c.MAP),
		[c.FEATURE_LIST]: new ListController(c.FEATURE_LIST),
		[c.TIME_FILTER]: new FilterController(c.TIME_FILTER, timeFilter),
		[c.TAG_FILTER]: new FilterController(
			c.TAG_FILTER,
			createTagFilterFunction(),
		),
		[c.USER_GEOLOCATION]: new UserGeolocationController(c.USER_GEOLOCATION),
		[c.FEATURE_SOURCES]: new FeatureSourcesController(c.FEATURE_SOURCES),
		[c.FEATURE_SELECTIONS]: new FeatureSelectionsController(
			c.FEATURE_SELECTIONS,
		),
	};
}
