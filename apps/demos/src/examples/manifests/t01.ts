import type {ExampleInfo} from "../shared/types.ts";

export const t01Examples: readonly ExampleInfo[] = [
	{
		slug: "01-cooling-accessible-services",
		title: "Cooling spots to share",
		summary:
			"Select a fountain, shaded garden or rest stop to copy its coordinates, share a link or show it on the map.",
		featureFocus: "Share a place or copy coordinates",
		packages: ["@mapsight/ui", "@mapsight/traffic-style"],
		apis: [
			"FeaturePlaceActions",
			"PlaceActions.Root",
			"PlaceActions.Share",
			"PlaceActions.CopyCoords",
			"PlaceActions.ShowOnMap",
		],
		tags: ["place-actions", "accessibility", "share", "coordinates"],
		scaffoldNotes: [
			"The FeaturePlaceActions slot receives the selected feature. Set copyCoords to true to offer coordinate copying for an ordinary point.",
			"The share link uses the feature ID. Keep IDs stable when replacing the four fictional locations.",
		],
	},
	{
		slug: "02-old-town-heritage-walk",
		title: "A closer look at the old town",
		summary:
			"Pick a numbered stop to open a clue about the old town. Select that row again to bring back the full walk.",
		featureFocus: "Expand a selected list item",
		packages: ["@mapsight/ui", "@mapsight/traffic-style"],
		apis: [
			"featureList",
			"detailsInList",
			"showSelectedOnly",
			"deselectOnClick",
		],
		tags: ["heritage", "selection", "inline-details", "walk"],
		scaffoldNotes: [
			"Pair detailsInList with showSelectedOnly to keep the current stop and its description together.",
			"Enable deselectOnClick so the selected row can restore the full itinerary.",
		],
	},
	{
		slug: "03-zero-waste-refill-finder",
		title: "Refills without a jar",
		summary:
			"Check “Borrow a jar” to keep only shops with deposit jars on both the map and the list.",
		featureFocus: "Filter map and list with one checkbox",
		packages: ["@mapsight/ui", "@mapsight/traffic-style"],
		apis: [
			"withFilter",
			"TAG_FILTER",
			"createTagVisibleSelector",
			"setTagVisible",
			"MapOverlayTopLeft",
		],
		tags: ["refill", "tag-filter", "map-overlay", "shops"],
		scaffoldNotes: [
			"Attach TAG_FILTER to the source used by both the layer and the list.",
			"The checkbox reads and writes the same source, tag group and tag. Its checked state comes from Mapsight.",
		],
	},
	{
		slug: "04-museum-open-studio-guide",
		title: "Open studios after dark",
		summary:
			"Explore six drop-in workshops across two pages. Select a studio to load its workshop notes.",
		featureFocus: "Load details on selection",
		packages: ["@mapsight/ui", "@mapsight/traffic-style"],
		apis: ["detailsUrl", "paginationControl", "itemsPerPage"],
		tags: ["culture", "details-url", "html", "pagination"],
		scaffoldNotes: [
			"The default browser plugins fetch the selected feature’s detailsUrl as HTML.",
			"The sample embeds trusted HTML in data URLs. Replace them with URLs for trusted HTML fragments to load the content from a server.",
		],
	},
	{
		slug: "05-multi-campus-explorer",
		title: "Study spots across campus",
		summary:
			"Jump between the arts, science and main campuses. The same six study spaces stay in the list.",
		featureFocus: "Zoom to preset regions",
		packages: ["@mapsight/ui", "@mapsight/traffic-style"],
		apis: ["regions", "bounds", "label"],
		tags: ["regions", "campus", "bounds", "map-view"],
		scaffoldNotes: [
			"Each region needs a label and bounds in the map projection. The helper projects longitude and latitude from EPSG:4326 to EPSG:3857.",
			"The overview is another region. Changing regions moves the view without filtering the source.",
		],
	},
	{
		slug: "06-trailheads-geolocation-distance",
		title: "Which trail starts closest?",
		summary:
			"Simulate a position by the river or lake to see straight-line distances and reorder four trailheads, nearest first.",
		featureFocus: "Sort places by distance",
		packages: ["@mapsight/ui", "@mapsight/traffic-style", "@mapsight/core"],
		apis: [
			"userGeolocation",
			"REQUEST_GEOLOCATION",
			"getGeolocationSuccess",
			"listSorting",
			"distanceLabel",
		],
		tags: ["geolocation", "distance", "trails", "sorting"],
		scaffoldNotes: [
			"The two buttons simulate a location request and a successful fix. They never call the browser geolocation API.",
			"getGeolocationSuccess takes latitude, longitude and accuracy in metres. GeoJSON point coordinates use longitude first.",
			"Set listSorting to geolocation for nearest-first ordering and enable distanceLabel to show distances.",
		],
	},
	{
		slug: "07-after-hours-pharmacy-places",
		title: "After-hours pharmacy finder",
		summary:
			"Choose a transit hub or district in the list’s sort menu to reorder four fictional pharmacies by distance.",
		featureFocus: "Sort from a chosen landmark",
		packages: ["@mapsight/ui", "@mapsight/traffic-style"],
		apis: [
			"places",
			"listDefaultSortingByFeatureSource",
			"sortControl",
			"featureList",
		],
		tags: ["places", "distance", "sorting", "pharmacies"],
		scaffoldNotes: [
			"Place coordinates use x for longitude and y for latitude. Group related places under entries.",
			"Use a comma-separated path such as hubs,central for the source’s default starting point.",
		],
	},
	{
		slug: "08-farmers-markets-grouped-list",
		title: "From morning markets to night bites",
		summary:
			"Explore six markets under three headings. Numbered group names keep morning stalls, weekend produce and night food in order.",
		featureFocus: "Group and order list sections",
		packages: ["@mapsight/ui", "@mapsight/traffic-style"],
		apis: ["group", "renderGroupAs", "v8_automaticHeadings"],
		tags: ["markets", "grouping", "headings", "list"],
		scaffoldNotes: [
			"Set properties.group on each feature. Leading digits determine section order and remain visible in the heading.",
			"Use renderGroupAs with auto and enable v8_automaticHeadings to let Mapsight choose the heading level.",
		],
	},
	{
		slug: "09-repair-cafes-tag-junctions",
		title: "Find a repair café",
		summary:
			"Choose all the skills you need and any day you can visit. Try soldering and 3D printing, then narrow the results to Saturday.",
		featureFocus: "Combine AND and OR tag filters",
		packages: ["@mapsight/ui", "@mapsight/traffic-style"],
		apis: [
			"tagGroups",
			"andJunction",
			"tagSwitcher",
			"withFilter",
			"TAG_FILTER",
		],
		tags: ["repair", "facets", "and-or", "tag-filter"],
		scaffoldNotes: [
			"Set andJunction to true for the skills group and false for the days group on every feature.",
			"Selected groups must both match. Point tagSwitcher and the filtered layer at the same source.",
		],
	},
	{
		slug: "10-cargo-bike-smart-search",
		title: "A cargo bike for the job",
		summary:
			"Choose a search shortcut or type a combination of location and equipment in the list filter.",
		featureFocus: "Search across multiple fields",
		packages: ["@mapsight/ui", "@mapsight/traffic-style"],
		apis: [
			"filterListQuery",
			"filterControl",
			"listInformation",
			"featureList",
		],
		tags: ["search", "cargo-bike", "list-filter", "shortcuts"],
		scaffoldNotes: [
			"The list matches every search term, including terms found in different fields such as name and listInformation.",
			"The shortcuts dispatch filterListQuery. An empty query restores all rows. This filter leaves the map markers in place.",
		],
	},
	{
		slug: "101-gig-night",
		title: "Jazz and a midnight snack",
		summary:
			"Browse gigs or late kitchens in one list while both sets of markers stay on the map.",
		featureFocus: "Switch lists by layer",
		packages: ["@mapsight/ui", "@mapsight/traffic-style"],
		apis: [
			"setFeatureSourceId",
			"layerSwitcher",
			"interactiveFeatures",
			"featureList",
		],
		tags: ["directory", "layer switcher", "feature source", "music"],
		scaffoldNotes: [
			"Enable setFeatureSourceId on the external layer switcher. The fourth argument to metaData includes a layer in that switcher.",
			"Each name selects a single list source. Hiding the active layer clears the list until you choose a name again.",
		],
	},
	{
		slug: "102-keyboard-poetry",
		title: "Three lines across town",
		summary:
			"Jump from a toolbar to the poem list, move between titles with the arrow keys and press Enter to read a line.",
		featureFocus: "Navigate places by keyboard",
		packages: ["@mapsight/ui", "@mapsight/traffic-style"],
		apis: [
			"useAppChannelDispatchEvent",
			"APP_EVENT_FOCUS_FEATURE_LIST",
			"APP_EVENT_SCROLL_TO_FEATURE_LIST",
			"skipLinks",
		],
		tags: ["keyboard", "accessibility", "focus", "list", "poetry"],
		scaffoldNotes: [
			"Send the scroll and focus events from a child of the same Mapsight instance as the list. The list remembers the most recently focused row.",
			"Enable skipLinks for keyboard shortcuts to the available sections. The list handles arrow keys, Home and End.",
		],
	},
];
