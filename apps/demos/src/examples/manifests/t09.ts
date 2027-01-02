import type {ExampleInfo} from "../shared/types.ts";

export const t09Examples: readonly ExampleInfo[] = [
	{
		slug: "81-headless-tailwind-showroom",
		title: "Open studios in Braunschweig",
		summary:
			"Choose a studio to zoom in, or select its pin to highlight the matching card in the sidebar.",
		featureFocus: "Build a custom sidebar and zoom controls",
		packages: [
			"@mapsight/ui",
			"@mapsight/core",
			"@mapsight/traffic-style",
			"tailwindcss",
		],
		apis: [
			"useMapZoom",
			"MapFrame",
			"Instance",
			"useFeatureSelection",
			"useMapActions",
			"animate",
		],
		tags: ["headless", "tailwind", "selection", "showrooms"],
		scaffoldNotes: [
			"Render the map and controls inside one Instance so they share a store.",
			"Give the map a height. The animate action takes the studio center in map coordinates.",
		],
	},
	{
		slug: "82-surgical-slot-swap-desk-booking",
		title: "Coworking desk reservations",
		summary:
			"Select a desk and reserve it for the day. Reopen its details to check or cancel your reservation.",
		featureFocus: "Add a booking button to place details",
		packages: ["@mapsight/ui", "@mapsight/core", "@mapsight/traffic-style"],
		apis: [
			"FeaturePlaceActions",
			"FeaturePlaceActionsProps",
			"useFeatureSourceActions",
			"updateFeatureProperty",
		],
		tags: ["slots", "booking", "coworking", "details"],
		scaffoldNotes: [
			"Import FeaturePlaceActionsProps to type the replacement component and load its slot declaration.",
			"Reservations live in the feature source for this demo session. Reloading clears them.",
		],
	},
	{
		slug: "86-dual-theme-light-dark-tokens",
		title: "Network monitoring",
		summary:
			"Switch a network map between day and night. Watch the same list, controls and selected node change color while the map stays in place.",
		featureFocus: "Switch between light and dark themes",
		packages: ["@mapsight/ui", "@mapsight/traffic-style"],
		apis: ["data-ms-theme", "Instance"],
		tags: ["theme", "dark-mode", "tokens", "css"],
		scaffoldNotes: [
			"Load the day-night theme after the default UI styles. Set data-ms-theme to light or dark on a parent of the map.",
			"The theme changes the interface. OpenStreetMap raster tiles retain their original colors.",
		],
	},
	{
		slug: "84-custom-filter-ev-power-open",
		title: "Find a Fast Charger",
		summary:
			"Combine minimum power, round-the-clock access and step-free access. One filter updates the markers, list and station count together.",
		featureFocus: "Connect filters to a map and list",
		packages: ["@mapsight/ui", "@mapsight/core", "@mapsight/traffic-style"],
		apis: [
			"FilterController",
			"withFilter",
			"mergeFilterOptions",
			"createFilteredFeatureSourceSelector",
		],
		tags: ["filter", "ev", "charging", "accessibility"],
		scaffoldNotes: [
			"Register the controller under the same name passed to withFilter.",
			"Use mergeFilterOptions for each input so changes preserve the other criteria.",
		],
	},
	{
		slug: "83-field-ops-dispatch-slots",
		title: "Nearest Crew Dispatch",
		summary:
			"Pan the crosshair to a job site. The overlay finds the closest depot and marks the assigned site with its crew letter.",
		featureFocus: "Add a live overlay at the map center",
		packages: [
			"@mapsight/ui",
			"@mapsight/core",
			"@mapsight/traffic-style",
			"ol",
		],
		apis: ["MapOverlayStart", "useMapView", "setData"],
		tags: ["slots", "overlay", "distance", "dispatch"],
		scaffoldNotes: [
			"Convert the map center to longitude and latitude before measuring distance with OpenLayers getDistance.",
			"Each assignment replaces the previous local marker. No messages are sent to crews.",
		],
	},
	{
		slug: "118-entrance-dialog",
		title: "Three Ways into the Concert Hall",
		summary:
			"Compare steps, ramps and level paths in a dialog. Choose a gate to highlight its marker, or press Escape to keep your current entrance.",
		featureFocus: "Select a map feature in a native dialog",
		packages: ["@mapsight/ui", "@mapsight/core", "@mapsight/traffic-style"],
		apis: [
			"NativeDialog",
			"useFeatureSelection",
			"selectedFeatureSelector",
		],
		tags: ["accessibility", "dialog", "focus", "selection"],
		scaffoldNotes: [
			"Keep NativeDialog mounted and control it with isOpen. Supply a title for its accessible name.",
			"Use the same feature IDs in the dialog and map layer so either can update the entrance description.",
		],
	},
	{
		slug: "85-search-this-area-bounds-filter",
		title: "Search This Area",
		summary:
			"Zoom or pan, then search the visible area for places to stay. Results stay fixed until you search again or reset the filter.",
		featureFocus: "Filter by the current map bounds",
		packages: [
			"@mapsight/ui",
			"@mapsight/core",
			"@mapsight/traffic-style",
			"ol",
		],
		apis: [
			"useMapSelector",
			"viewExtentSelector",
			"FilterController",
			"withFilter",
			"mergeFilterOptions",
		],
		tags: ["bounds", "search", "viewport", "rentals"],
		scaffoldNotes: [
			"Transform the map extent from EPSG:3857 to the GeoJSON coordinates in EPSG:4326 before testing the points.",
			"Reset clears the saved bounds and keeps the current map position.",
		],
	},
	{
		slug: "90-synchronized-dual-map-comparator",
		vectorStyles: ["common", "evClusters", "outageClusters"],
		title: "Compare Two Maps in Sync",
		summary:
			"Pan or zoom the charging map to compare it with nearby roadworks at the same scale. The second map mirrors the first.",
		featureFocus: "Synchronize two map views",
		packages: [
			"@mapsight/ui",
			"@mapsight/core",
			"@mapsight/vector-style-compiler",
			"ol",
		],
		apis: [
			"Instance",
			"MapFrame",
			"useMapView",
			"useMapActions",
			"animate",
		],
		tags: ["headless", "multiple-maps", "synchronization", "comparison"],
		scaffoldNotes: [
			"Give each map its own Instance and pass the leading view to the comparison pane.",
			"Disable interactions on the following map to keep updates flowing in one direction.",
		],
	},
	{
		slug: "117-keyboard-reading-rooms",
		title: "A Quiet Place to Read",
		summary:
			"Choose a reading room from the list or map. A live region in the list header announces the room name, free seats and accessibility details.",
		featureFocus: "Announce selections to screen readers",
		packages: ["@mapsight/ui", "@mapsight/traffic-style"],
		apis: [
			"FeatureList",
			"headerAs",
			"selectedFeatureSelector",
			"deselectOnClick",
		],
		tags: ["accessibility", "screen reader", "live region", "selection"],
		scaffoldNotes: [
			"Pass a custom header to FeatureList and read the selected feature from the same Instance as the map.",
			"Keep the status region mounted. The aria-atomic attribute asks screen readers to announce the room name and details together.",
		],
	},
	{
		slug: "88-multilingual-domain-terminology",
		title: "A Bilingual Charging Directory",
		summary:
			"Switch between English and German, then search the list. The filter label, result announcements and empty state use charging terminology.",
		featureFocus: "Customize translations by language",
		packages: ["@mapsight/ui", "@mapsight/traffic-style"],
		apis: [
			"registerTranslations",
			"getDocumentLanguage",
			"setDocumentLanguage",
			"lang",
		],
		tags: ["i18n", "language", "translations", "charging"],
		scaffoldNotes: [
			"Use distinct locale variants so the built-in English and German catalogs remain available to other examples.",
			"Mapsight shares the active language across the page. Restore it when leaving the directory.",
		],
	},
	{
		slug: "87-wcag-v8-future-flags-audit",
		title: "Inspect the Heading Outline",
		summary:
			"Change the base heading level and select a civic service. A live outline shows the headings Mapsight renders for the title, groups and details.",
		featureFocus: "Match heading levels to the page",
		packages: ["@mapsight/ui", "@mapsight/traffic-style"],
		apis: [
			"v8_automaticHeadings",
			"baseLevel",
			"renderGroupAs",
			"skipLinks",
		],
		tags: ["accessibility", "headings", "keyboard", "future-flags"],
		scaffoldNotes: [
			"Set renderGroupAs to auto to include the grouped list in the heading hierarchy.",
			"Changing the base level remounts this demo. The outline shows DOM headings and does not certify WCAG conformance.",
		],
	},
	{
		slug: "89-resilient-error-boundary-channel",
		title: "Recover a Station Readout",
		summary:
			"Simulate a broken sensor widget, then retry it or choose another station. The map and list stay usable during recovery.",
		featureFocus: "Retry a failed widget without reloading the map",
		packages: ["@mapsight/ui", "@mapsight/core", "@mapsight/traffic-style"],
		apis: ["ErrorBoundary", "resetKeys", "useFeatureSelection"],
		tags: ["recovery", "error-boundary", "sensors", "react"],
		scaffoldNotes: [
			"The simulated exception occurs during rendering and is intentionally logged in the console.",
			"The retry button remounts the readout. A new station ID also resets the boundary.",
		],
	},
];
