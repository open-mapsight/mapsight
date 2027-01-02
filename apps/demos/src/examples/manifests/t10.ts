import type {ExampleInfo} from "../shared/types.ts";

export const t10Examples: readonly ExampleInfo[] = [
	{
		slug: "91-cms-snippet-embed-factory",
		title: "A weekend guide for a CMS",
		summary:
			"Switch between coffee, vinyl and books, choose a starting zoom and copy the matching JSX for an article.",
		featureFocus: "Embed a reusable map in a CMS",
		packages: ["@mapsight/ui", "@mapsight/traffic-style"],
		apis: [
			"Instance",
			"MapsightMap",
			"plain",
			"interactiveFeatures",
			"markerCaption",
		],
		tags: ["cms", "jsx", "embed", "guide"],
		scaffoldNotes: [
			"Register the exported WeekendMap component in your React or MDX host before using the JSX snippet.",
			"Each guide supplies local sample points. Replace the coordinates and captions with your own stops.",
		],
	},
	{
		slug: "92-multi-map-editorial-article",
		title: "Two maps in one story",
		summary:
			"Explore opposite banks of the Oker in independent maps. Each chapter keeps its own selected stop and zoom.",
		featureFocus: "Run independent maps on one page",
		packages: ["@mapsight/ui", "@mapsight/core", "@mapsight/traffic-style"],
		apis: [
			"Instance",
			"Heading",
			"baseLevel",
			"selectedFeatureSelector",
			"useFeatureSelection",
		],
		tags: ["article", "multi-map", "headings", "selection"],
		scaffoldNotes: [
			"Place each chapter and its controls inside the corresponding Instance provider.",
			"With v8_automaticHeadings enabled, baseLevel 3 places chapter headings below the article’s h2.",
		],
	},
	{
		slug: "93-persistent-spa-route-map",
		title: "One map across itinerary routes",
		summary:
			"Follow a train arrival, museum visit and garden walk. Each URL fragment moves the camera and replaces the stops in one mounted map.",
		featureFocus: "Keep a map mounted across routes",
		packages: ["@mapsight/ui", "@mapsight/core", "@mapsight/traffic-style"],
		apis: [
			"Instance",
			"setData",
			"useFeatureSelection",
			"useMapActions",
			"animate",
		],
		tags: ["spa", "routes", "hash", "history"],
		scaffoldNotes: [
			"Keep the Instance options and base config stable across routes.",
			"Clear the outgoing selection before replacing the stops. Project each chapter center to the map’s coordinate system before animating.",
		],
	},
	{
		slug: "94-compact-map-snapshot",
		title: "A smaller map snapshot",
		summary:
			"Measure a market directory before and after removing derived indexes. Restore the compact JSON in a fresh map and inspect its rebuilt lookup tables.",
		featureFocus: "Compact and restore feature sources",
		packages: ["@mapsight/ui", "@mapsight/core", "@mapsight/traffic-style"],
		apis: ["compactFeatureSourceIndexes", "reHydratedState", "Instance"],
		tags: ["cms", "snapshot", "rehydration", "json"],
		scaffoldNotes: [
			"Serialize a copy of the featureSources slice. Keep its data collections intact so core can rebuild ids and featuresById.",
			"The byte counts cover the sample JSON payload in the browser. The snapshot excludes the camera and other app state.",
		],
	},
	{
		slug: "95-seo-place-jsonld-og-cards",
		title: "Place metadata and social cards",
		summary:
			"Select a cultural venue to preview its Open Graph card, canonical URL and Schema.org JSON-LD.",
		featureFocus: "Generate place metadata and social cards",
		packages: ["@mapsight/ui", "@mapsight/core", "@mapsight/traffic-style"],
		apis: ["selectedFeatureSelector", "buildPlacePageMeta", "PlaceOgCard"],
		tags: ["seo", "open-graph", "json-ld", "schema.org"],
		scaffoldNotes: [
			"Supply a feature name, stable ID, location and ogImage URL. Replace the example domain with your published site.",
			"PlaceOgCard is a React preview. The demo leaves the host document head unchanged.",
		],
	},
	{
		slug: "96-cms-config-review",
		title: "Check a map block before publishing",
		summary:
			"Edit the night market layer’s JSON. A failed schema check identifies the field and keeps the last valid preview on screen.",
		featureFocus: "Validate a map configuration before publishing",
		packages: ["@mapsight/ui", "@mapsight/traffic-style"],
		apis: ["mapsightConfigSchema", "formatZodError", "interactiveFeatures"],
		tags: ["validation", "cms", "schema", "configuration"],
		scaffoldNotes: [
			"Wrap the draft layer in map.layers to get a readable error path from formatZodError.",
			"Only copy the validated title and visibility into the preview. The host supplies the layer type, source and style.",
		],
	},
	{
		slug: "97-live-layer-credits",
		title: "Credits that follow visible layers",
		summary:
			"Toggle murals and open studios to see the source line update with the layers Mapsight renders.",
		featureFocus: "Show credits for visible layers",
		packages: ["@mapsight/ui", "@mapsight/traffic-style"],
		apis: ["metaData", "useLayerVisibility", "useVisibleLayerAttributions"],
		tags: ["attribution", "layers", "credits", "art"],
		scaffoldNotes: [
			"Set a plain attribution on each collection’s layer metadata.",
			"Render the overlay credits as text and keep the OpenStreetMap copyright link visible beneath the map.",
		],
	},
	{
		slug: "98-source-aware-permalinks",
		title: "A direct link to the night stage",
		summary:
			"Open a festival permalink that reveals a normally hidden programme and selects the linked stage.",
		featureFocus: "Reveal hidden layers from feature links",
		packages: ["@mapsight/ui", "@mapsight/core", "@mapsight/traffic-style"],
		apis: [
			"resolveFeaturePermalink",
			"parseFeatureSourceSearchParam",
			"applyFeatureSourceReveal",
			"useFeatureSelection",
		],
		tags: ["permalink", "deep-link", "festival", "layers"],
		scaffoldNotes: [
			"Match layer IDs to source IDs. List the default day source in impliedFeatureSourceIds to omit it from the URL.",
			"Read the recipient’s feature and src parameters on mount. Return the reveal cleanup function from the effect.",
		],
	},
	{
		slug: "99-editorial-camera-bookmark",
		title: "Save the cover map’s framing",
		summary:
			"Pan and zoom to a favourite crop, save its center and resolution, then return to it from the city overview.",
		featureFocus: "Save and restore the map view",
		packages: ["@mapsight/ui", "@mapsight/core", "@mapsight/traffic-style"],
		apis: ["useMapView", "useMapActions", "animate"],
		tags: ["camera", "bookmark", "editorial", "viewport"],
		scaffoldNotes: [
			"Capture resolution for precise playback because the view’s zoom field is rounded.",
			"The bookmark lives in React state for this session. Keep the saved center in map coordinates and convert only the display text.",
		],
	},
	{
		slug: "100-night-lines-png",
		title: "Export a night transit map as PNG",
		summary:
			"Frame a two-line transit diagram and download the rendered vector layer against a midnight background.",
		featureFocus: "Export a map as PNG",
		packages: ["@mapsight/ui", "@mapsight/core", "@mapsight/lib-ol", "ol"],
		apis: [
			"useMapController",
			"MapsightStyleFunction",
			"useMapActions",
			"fitLayer",
		],
		tags: ["png", "canvas", "export", "transit"],
		scaffoldNotes: [
			"Keep the diagram in one local canvas vector layer. This export reads that single layer and paints a background beneath it.",
			"The PNG dimensions follow the current layer canvas. The controls and page header stay outside the file.",
		],
	},
	{
		slug: "119-opt-in-wheel-zoom",
		title: "Between two bridges",
		summary:
			"Scroll through a walking guide without zooming its map. Enable wheel zoom to inspect a bridge, then turn it off to resume reading.",
		featureFocus: "Make mouse wheel zoom optional",
		packages: ["@mapsight/ui", "@mapsight/core", "@mapsight/traffic-style"],
		apis: ["MouseWheelZoom", "useMapInteraction", "useMapZoom"],
		tags: ["embed", "scroll", "zoom", "interactions"],
		scaffoldNotes: [
			"Copy the default interactions before setting MouseWheelZoom to inactive. This preserves drag, pinch and keyboard controls.",
			"Bind the checkbox to useMapInteraction so toggling it preserves the current view.",
		],
	},
	{
		slug: "120-seed-swap-geojson",
		title: "Take the seed swap home",
		summary:
			"Choose seed swap locations and download a GeoJSON collection with just their IDs, names and coordinates.",
		featureFocus: "Export selected places as GeoJSON",
		packages: ["@mapsight/ui", "@mapsight/core", "@mapsight/traffic-style"],
		apis: [
			"createAllFeatureIdsSelector",
			"select",
			"deselect",
			"featureSelections",
		],
		tags: ["publishing", "download", "GeoJSON", "selection"],
		scaffoldNotes: [
			"Use a selection without a maximum so the checkboxes can include several locations at once.",
			"Build the file from the original GeoJSON coordinates. Copy only the properties you want to publish.",
		],
	},
];
