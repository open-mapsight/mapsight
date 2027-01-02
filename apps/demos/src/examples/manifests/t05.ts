import type {ExampleInfo} from "../shared/types.ts";

const mapPackages = ["@mapsight/ui", "@mapsight/core"];
const iconPackages = [...mapPackages, "@mapsight/traffic-style"];
const stylePackages = [...mapPackages, "@mapsight/vector-style-compiler"];

export const t05Examples: readonly ExampleInfo[] = [
	{
		slug: "41-ev-charger-aggregate-clusters",
		vectorStyles: ["common", "evClusters"],
		title: "Where can I charge?",
		summary:
			"See how many charging bays are free in each cluster. Open a badge and select a station to check its four bays.",
		featureFocus: "Sum available bays in each cluster",
		packages: stylePackages,
		apis: [
			"getMapController",
			"setClusterFeaturePropertiesFunction",
			"clusterFeatures",
			"interactiveFeatures",
		],
		tags: ["clustering", "aggregation", "ev-charging", "availability"],
		scaffoldNotes: [
			"Register the aggregation function on the map controller in afterCreate. Keep the original cluster properties when adding the total.",
			"The evClusters style reads availBadge and availTier. A cluster turns amber when fewer than 40% of its bays are free and red when all are occupied.",
		],
	},
	{
		slug: "42-mobility-hub-radial-spiderfy",
		title: "Four services at one stop",
		summary:
			"Choose a mobility hub to fan out its bus, bike, carshare and parcel locker icons around a single location.",
		featureFocus: "Fan out overlapping markers",
		packages: iconPackages,
		apis: [
			"spreadFeaturesIfCloseToMinResolution",
			"spreadRadius",
			"useMapActions",
			"animate",
			"useMapZoom",
		],
		tags: ["spiderfy", "clustering", "transit", "overlap"],
		scaffoldNotes: [
			"Keep all four points at their original coordinates. The cluster manager spreads the displayed icons near the maximum zoom.",
			"Set spreadRadius in pixels and include the spread styles from the traffic style package to draw the connecting lines.",
		],
	},
	{
		slug: "43-severity-outage-clusters",
		vectorStyles: ["common", "outageClusters"],
		title: "Which outage needs attention?",
		summary:
			"Read the total number of affected homes on each badge. Its color indicates the largest single outage in that group.",
		featureFocus: "Show total impact and peak severity",
		packages: stylePackages,
		apis: [
			"getMapController",
			"setClusterFeaturePropertiesFunction",
			"clusterFeatures",
			"useFeatureSelection",
		],
		tags: ["clustering", "aggregation", "outages", "severity"],
		scaffoldNotes: [
			"Calculate the sum and maximum separately in the cluster callback. The outageClusters style uses affectedLabel for text and maxSeverity for color.",
			"Use the same severity thresholds for individual points and clusters so the color keeps its meaning at every zoom.",
		],
	},
	{
		slug: "44-webgl-tree-canopy-sliders",
		title: "The oldest trees in the city",
		summary:
			"Filter 8,000 simulated trees by age and scale their canopies. Older trees appear in darker green.",
		featureFocus: "Filter and scale WebGL points",
		packages: mapPackages,
		apis: [
			"WebGLVectorLayer",
			"webglStyle",
			"styleVariables",
			"useMapActions",
			"setLayerOption",
		],
		tags: ["webgl", "trees", "filter", "sliders"],
		scaffoldNotes: [
			"Register WebGLVectorLayer in the olProxy dependencies. This example requires browser WebGL support.",
			"Use var expressions in the filter and circle radius, then update styleVariables on the existing layer. The source keeps all 8,000 trees.",
		],
	},
	{
		slug: "45-hybrid-webgl-css-selection",
		title: "Spot a sensor in a crowd",
		summary:
			"Hover over or select one of 4,000 WebGL dots. A second layer draws a detailed icon for each highlighted or selected sensor.",
		featureFocus: "Highlight WebGL points with canvas icons",
		packages: iconPackages,
		apis: [
			"WebGLVectorLayer",
			"featureSelections",
			"interactiveFeatures",
			"useLayerVisibility",
		],
		tags: ["webgl", "canvas", "selection", "sensors"],
		scaffoldNotes: [
			"Point both layers at the same sensors source. Configure mouse and touch selections on the WebGL layer.",
			"Limit the canvas source to the select and highlight selections. The visibility checkbox controls only this layer.",
		],
	},
	{
		slug: "46-live-polling-freeze-board",
		title: "Freeze the bike dock board",
		summary:
			"Pause a simulated feed of free bike spaces, inspect the last readings, then resume polling every 2.5 seconds.",
		featureFocus: "Pause and resume feed polling",
		packages: iconPackages,
		apis: [
			"xhrJsonRefreshing",
			"pauseRefreshUntilNextLoad",
			"load",
			"featureSourceToView",
			"AsyncStatusRegion",
		],
		tags: ["polling", "refresh", "bike-sharing", "async-status"],
		scaffoldNotes: [
			"The mock feed sends Cache-Control no-store. Replace its URL with a GeoJSON endpoint and remove useMockFeeds for live readings.",
			"Pause scheduled refreshes on teardown. A forced load resumes the timer and fetches a fresh reading.",
		],
	},
	{
		slug: "47-hover-warming-cache-purge",
		title: "A district ahead",
		summary:
			"Hover over a district or focus it with the keyboard to fetch its places in advance. A check mark shows which districts are cached.",
		featureFocus: "Prefetch and clear cached GeoJSON",
		packages: iconPackages,
		apis: [
			"createMemoryFeatureSourceCache",
			"warmFeatureSourceUrl",
			"purgeDocumentCacheEntries",
			"xhrJson",
		],
		tags: ["cache", "prefetch", "geojson", "districts"],
		scaffoldNotes: [
			"Pass the same memory cache to createOptions and warmFeatureSourceUrl. Mock responses declare a five-minute max-age.",
			"Clearing the cache leaves the current map intact. The next request for a district fetches its data again.",
		],
	},
	{
		slug: "48-multi-feed-ops-settled-gate",
		title: "Are all three feeds ready?",
		summary:
			"Refresh roadworks, gritting and air readings together. Each feed reports its own state while the summary waits for all three.",
		featureFocus: "Wait for multiple feeds to finish",
		packages: iconPackages,
		apis: [
			"whenFeatureSourcesSettled",
			"useFeatureSourceLoadState",
			"load",
			"xhrJson",
		],
		tags: ["feeds", "async-status", "errors", "retry"],
		scaffoldNotes: [
			"Start the next-completion wait before dispatching forced loads. Pass an AbortSignal to release the subscription when the demo closes.",
			"A settled result may include errors. Inspect the state of each source before reporting success.",
		],
	},
	{
		slug: "49-declarative-camera-director",
		vectorStyles: ["common", "trails"],
		title: "Frame a walking trail",
		summary:
			"Select a trail on the map or in the toolbar. The camera fits its full length inside the dashed frame.",
		featureFocus: "Fit a selection with map padding",
		packages: stylePackages,
		apis: [
			"fitFeaturesInViewSelections",
			"fitFeaturesInViewOptions",
			"keepFeaturesInViewSelections",
			"useMapActions",
			"fitLayer",
		],
		tags: ["camera", "selection", "padding", "trails"],
		scaffoldNotes: [
			"Use the same pixel inset for the dashed guide and the four fit padding values.",
			"Set skipIfInView to false to zoom in even when the entire trail is already visible. Use keepZoom for resize fits.",
		],
	},
	{
		slug: "50-live-shuttle-telemetry-stream",
		vectorStyles: ["common", "simplestyle"],
		title: "Follow a moving shuttle",
		summary:
			"Track three simulated shuttles on color-coded loops. Choose one to keep it in view or pause the whole fleet.",
		featureFocus: "Track moving points by ID",
		packages: iconPackages,
		apis: [
			"updateFeatureGeometry",
			"centerFeaturesInViewSelections",
			"useFeatureSelection",
			"useMapActions",
			"animate",
		],
		tags: ["telemetry", "shuttles", "geometry", "tracking"],
		scaffoldNotes: [
			"Keep the route lines on a separate layer and update the moving points by their stable IDs every 250 milliseconds.",
			"Interpolate positions in map coordinates, then convert each point to longitude and latitude for the GeoJSON source.",
		],
	},
	{
		slug: "109-find-a-parcel-locker",
		title: "Where is my parcel locker?",
		summary:
			"Choose a locker code to open its cluster. The map shows the other lockers nearby and highlights the one you need.",
		featureFocus: "Reveal a cluster member by ID",
		packages: iconPackages,
		apis: [
			"clusterFeatures",
			"fitInViewSelections",
			"fitInViewOptions",
			"useFeatureSelection",
		],
		tags: ["clustering", "selection", "lookup", "lockers"],
		scaffoldNotes: [
			"Give each locker a stable feature ID and use the same code in the picker.",
			"The cluster manager listens for the select selection. Set skipIfInView to false so the group expands even when its badge is already visible.",
		],
	},
	{
		slug: "110-concert-exit-flow",
		title: "After the concert",
		summary:
			"Switch between the direction and volume of a simulated crowd leaving a concert. Each sample has a heading and a pedestrian count.",
		featureFocus: "Swap WebGL point symbols at runtime",
		packages: mapPackages,
		apis: [
			"WebGLVectorLayer",
			"webglStyle",
			"shape-rotation",
			"circle-radius",
			"useMapActions",
			"setLayerOption",
		],
		tags: ["webgl", "symbols", "rotation", "pedestrians"],
		scaffoldNotes: [
			"Set the webglStyle option on the existing layer. Both styles use the same feature source.",
			"Store headings in radians clockwise from north. The triangles rotate with the map. This example requires WebGL.",
		],
	},
];
