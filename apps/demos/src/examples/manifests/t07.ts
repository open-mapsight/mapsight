import type {ExampleInfo} from "../shared/types.ts";

export const t07Examples: readonly ExampleInfo[] = [
	{
		slug: "61-night-market-bottom-sheet",
		title: "Night market in a bottom sheet",
		summary:
			"Pick a stall, then drag the handle or use its arrow keys. The menu takes space from the map as it grows.",
		featureFocus: "Resize a bottom sheet for place details",
		packages: ["@mapsight/core", "@mapsight/ui", "@mapsight/traffic-style"],
		apis: [
			"FeatureSelectionSheet",
			"bottomSheetSnaps",
			"selectedFeatureSelector",
			"useFeatureSelection",
		],
		tags: ["mobile", "bottom-sheet", "food", "selection"],
		scaffoldNotes: [
			"Place FeatureSelectionSheet below MapRow in a flex column with a definite height. The sheet measures the space available to the map and its siblings.",
			"The snap ratios are 0.32, 0.55 and 0.8. Mapsight reserves space for the map at the tallest setting.",
		],
	},
	{
		slug: "62-street-art-cycling-walk",
		title: "Eight murals, one walk",
		summary:
			"Follow eight numbered artworks with previous, next and dot controls. Each stop reveals a detail to look for.",
		featureFocus: "Cycle through tour stops on the map",
		packages: ["@mapsight/ui", "@mapsight/traffic-style"],
		apis: [
			"cyclingControl",
			"showSelectedOnly",
			"detailsInList",
			"fitFeaturesInViewSelections",
		],
		tags: ["tour", "street-art", "cycling", "list"],
		scaffoldNotes: [
			"Keep the feature collection in walking order and disable sorting. The cycling control wraps from the final stop to the first.",
			"Seed the select selection with the first feature ID so the list opens on one stop.",
		],
	},
	{
		slug: "63-context-menu-pin-dropper",
		title: "Pick a trail meeting point",
		summary:
			"Right-click or long-press a point between the trailheads. The menu drops a pin and offers coordinates and directions.",
		featureFocus: "Open a map menu with a long press",
		packages: ["@mapsight/ui", "@mapsight/traffic-style"],
		apis: ["createShareLinkPlugin", "FeaturePlaceActions", "enableDrawing"],
		tags: ["context-menu", "long-press", "coordinates", "navigation"],
		scaffoldNotes: [
			"App already renders MapPointContextMenu. The share plugin supplies the marked-point layer with its drawing tool disabled.",
			"With keyboard focus on the map, Shift+F10 opens the menu at the map centre. Navigation options depend on the device.",
		],
	},
	{
		slug: "64-keyboard-distance-tape-measure",
		title: "Measure the Oker loop by keyboard",
		summary:
			"Open the ruler, focus the map and pan with the arrow keys. Press Space at each bend. Watch the distance change as you add points.",
		featureFocus: "Measure distance with the keyboard",
		packages: ["@mapsight/ui", "@mapsight/traffic-style"],
		apis: [
			"createMeasureDistancePlugin",
			"keyboardDrawing",
			"MeasureDistanceButton",
			"MapOverlayTopLeft",
		],
		tags: ["keyboard", "distance", "drawing", "accessibility"],
		scaffoldNotes: [
			"Enable keyboardDrawing on the plugin and mount MeasureDistanceButton inside the same instance.",
			"Use Backspace to remove a vertex and Enter to finish. The line measures the path you draw without calculating a street route.",
		],
	},
	{
		slug: "65-park-rendezvous-share-pin",
		title: "Meet me by the picnic oak",
		summary:
			"Place a meeting pin among four park landmarks. Share the link to reopen the map at that exact spot.",
		featureFocus: "Share a link to a dropped pin",
		packages: ["@mapsight/ui", "@mapsight/traffic-style"],
		apis: [
			"createShareLinkPlugin",
			"SharePositionLinkButton",
			"createMarkedPointFeature",
			"keyboardDrawing",
			"markerZoom",
		],
		tags: ["sharing", "marker", "permalink", "keyboard"],
		scaffoldNotes: [
			"A marked point seeds the pin at the picnic oak. An incoming #lm fragment replaces it using latitude first and longitude second.",
			"The built-in button generates HTTPS links. Serve over HTTPS for direct sharing, or reuse the fragment on a local HTTP server.",
		],
	},
	{
		slug: "66-jazz-hour-time-filter",
		title: "Jazz night by the hour",
		summary:
			"Switch between five showtimes to see which stages are playing. The map and lineup read the same filtered source.",
		featureFocus: "Filter events by time",
		packages: ["@mapsight/core", "@mapsight/ui", "@mapsight/traffic-style"],
		apis: [
			"TIME_FILTER",
			"withFilter",
			"mergeFilterOptions",
			"createFilteredFeatureSourceSelector",
		],
		tags: ["time", "filter", "festival", "schedule"],
		scaffoldNotes: [
			"Store start and end on each feature’s top-level when object. Use ISO timestamps with a consistent offset.",
			"Set fromDate and toDate to the same instant to include every set in progress then, including its start and end.",
		],
	},
	{
		slug: "67-wildlife-view-permalinks",
		title: "Wildlife field bookmarks",
		summary:
			"Open a bookmark, choose a species or search the list, then share the link. The page address holds the map view, the layers and the filters.",
		featureFocus: "Save the map view, layers and filters in a URL",
		packages: ["@mapsight/ui", "@mapsight/traffic-style"],
		apis: [
			"createViewPermalinkPlugin",
			"tagFilterParameter",
			"listQueryParameter",
			"ShareViewButton",
			"showActiveFilter",
		],
		tags: ["permalink", "layers", "filters", "share", "hash", "wildlife"],
		scaffoldNotes: [
			"The map fragment contains zoom, latitude and longitude. Track only the places and the bus stops so the basemap stays visible.",
			"The search text ends up in the address and in shared links. Leave out listQueryParameter if visitors may type personal data.",
			"Create the plugin with the instance and call destroy on unmount to release its listeners and cancel pending address writes.",
		],
	},
	{
		slug: "68-secret-bookshops-deep-links",
		title: "Three bookshops to bookmark",
		summary:
			"Choose a bookseller to open its details and put the shop ID in the address. Revisit earlier picks with Back and Forward.",
		featureFocus: "Open place details from a deep link",
		packages: ["@mapsight/ui", "@mapsight/traffic-style"],
		apis: [
			"createFeatureDeepLinkPlugin",
			"FeatureSelectButton",
			"permanentLink",
			"selectedFeatureSelector",
		],
		tags: ["deep-link", "history", "selection", "bookshops"],
		scaffoldNotes: [
			"Set autoRemoveParameters to false to retain the feature query. Put the same ID in history state when navigating within the page.",
			"A modified click follows the permanent link. Destroy the plugin on unmount to restore the host’s history methods.",
		],
	},
	{
		slug: "69-lost-key-story-walk",
		title: "The key with two faces",
		summary:
			"A brass key, a crow and an old elm lead to a locked box. Choose the next chapter inside each place description.",
		featureFocus: "Link stops in a branching tour",
		packages: ["@mapsight/core", "@mapsight/ui", "@mapsight/traffic-style"],
		apis: ["description", "useFeatureSelection"],
		tags: [
			"story",
			"tour",
			"feature-links",
			"selection",
			"js-ms3-feature-link--map",
			"data-ms3-feature",
		],
		scaffoldNotes: [
			"Use trusted HTML for descriptions. Mapsight binds the map action to elements with the js-ms3-feature-link--map class.",
			"Each data-ms3-feature attribute names the next feature ID. The restart button selects the first chapter.",
		],
	},
	{
		slug: "70-pocket-garden-guide",
		title: "Pocket garden guide",
		summary:
			"Pick a garden in the list and flip to the map. Select another pin and return to the list to read its field note.",
		featureFocus: "Keep a selection across map and list views",
		packages: ["@mapsight/ui", "@mapsight/traffic-style"],
		apis: [
			"setMapVisible",
			"setListVisible",
			"mapVisible",
			"selectedFeatureSelector",
		],
		tags: ["mobile", "list", "map", "gardens"],
		scaffoldNotes: [
			"Keep both surfaces inside one Instance so the selection survives each switch. The mobile view displays the chosen garden’s details inline.",
			"The visibility actions change the map and list independently. Read mapVisible for the button label and selectedFeatureSelector for the title.",
		],
	},
	{
		slug: "113-bridge-passport",
		title: "Three bridges across the Oker",
		summary:
			"Check off each bridge as you cross it. Reload the page to see which stops you’ve already visited.",
		featureFocus: "Save tour progress on this device",
		packages: ["@mapsight/core", "@mapsight/ui", "@mapsight/traffic-style"],
		apis: [
			"createLocalStoragePlugin",
			"localStoragePaths",
			"createAllFeatureIdsSelector",
			"deselect",
		],
		tags: ["tour", "mobile", "local storage", "checklist"],
		scaffoldNotes: [
			"The highlight selection can hold several bridge IDs. Each checkbox adds or removes one ID.",
			"Give the tour its own storage key and save only the IDs. The map view stays independent of the checklist.",
		],
	},
	{
		slug: "114-towpath-compass",
		vectorStyles: ["common", "themed"],
		title: "Both ways along the towpath",
		summary:
			"Put the east or west gate at the top of the map for each leg of the walk. Watch the compass turn, then return to north up.",
		featureFocus: "Rotate the map to face the route",
		packages: ["@mapsight/core", "@mapsight/ui", "@mapsight/traffic-style"],
		apis: ["useMapActions", "setRotation", "useMapView", "rotation"],
		tags: ["mobile", "orientation", "compass", "rotation"],
		scaffoldNotes: [
			"Map rotation uses clockwise radians. A negative quarter turn puts east at the top.",
			"The compass reads the current view rotation. The route and both gates keep their original coordinates.",
		],
	},
];
