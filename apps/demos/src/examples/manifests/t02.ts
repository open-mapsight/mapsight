import type {ExampleInfo} from "../shared/types.ts";

export const t02Examples: readonly ExampleInfo[] = [
	{
		slug: "11-civic-combined-directory",
		title: "A directory that follows the map",
		summary:
			"Hide libraries or parks and watch the same places disappear from the searchable directory.",
		featureFocus: "List places from visible layers",
		packages: ["@mapsight/ui", "@mapsight/traffic-style"],
		apis: ["combinedFeatureSource", "combinedVisibleLayers", "featureList"],
		tags: ["directory", "list", "visibility", "layers"],
		scaffoldNotes: [
			"Assign unique feature IDs across the member sources. The plugin accepts an array when the source and layer IDs match.",
			"Keep the combined source selected in featureList. The layer switcher only needs to change visibility.",
		],
	},
	{
		slug: "12-festival-map-thumbnails",
		vectorStyles: ["common", "trails"],
		title: "A festival map after dark",
		summary:
			"Switch between the festival plan and the street map, then hide the lantern walk. Stage markers follow both choices.",
		featureFocus: "Link overlays to basemap choices",
		packages: ["@mapsight/ui", "@mapsight/core", "@mapsight/traffic-style"],
		apis: [
			"splitBaseLayers",
			"layerSwitcherPreviewUrl",
			"visibleWhenLayerIds",
		],
		tags: ["basemap", "thumbnails", "layers", "festival"],
		scaffoldNotes: [
			"Use isBaseLayer on the background choices and enable splitBaseLayers for a radio group.",
			"Set the preview width and display in CSS. List both parent IDs in visibleWhenLayerIds and leave the derived stage layer out of the switcher.",
		],
	},
	{
		slug: "13-ogc-wms-catalogue",
		title: "What can this WMS serve?",
		summary:
			"Paste a GetCapabilities document or edit the sample. Change projection to see which layer definitions Mapsight can build.",
		featureFocus: "Inspect WMS layers by projection",
		packages: ["@mapsight/ui"],
		apis: ["wmsCapabilitiesToLayers", "projection"],
		tags: ["OGC", "WMS", "XML", "projection", "GetCapabilities"],
		scaffoldNotes: [
			"Pass a GetCapabilities XML string to wmsCapabilitiesToLayers in the browser. The inspector sends no requests to the advertised server.",
			"Use the returned definition under map.layers after checking the service URL. Display the advertised titles as text.",
		],
	},
	{
		slug: "14-noise-map-mini-legend",
		vectorStyles: ["common", "simplestyle"],
		title: "A walk through street sounds",
		summary:
			"Read a compact key for quiet, busy and loud streets. Open the full legend for the listening walk’s survey notes.",
		featureFocus: "Expand a compact map legend",
		packages: ["@mapsight/ui", "@mapsight/traffic-style"],
		apis: ["MiniLegend", "metaDataWithLegend", "metaDataWithMiniLegend"],
		tags: ["legend", "noise", "overlay", "survey"],
		scaffoldNotes: [
			"Set miniLegendLayer to the ID of the visible layer and mount MiniLegend in an overlay slot.",
			"Legend strings render as HTML. Build them from trusted values such as the fixed color table here.",
		],
	},
	{
		slug: "15-vector-basemap-style-transforms",
		title: "The night tram",
		summary:
			"Compare day and night views of a tram network. A set of paint overrides changes the palette of one bundled vector tile.",
		featureFocus: "Recolor a MapLibre style",
		packages: ["@mapsight/ui", "@mapsight/core", "ol-mapbox-style"],
		apis: [
			"MapboxVectorLayer",
			"applyMapboxStyleTransforms",
			"setLayerProperties",
		],
		tags: ["vector tiles", "MVT", "MapLibre", "Mapbox", "theme", "transit"],
		scaffoldNotes: [
			"The project includes canal-tram.json with a fictional MVT tile at zoom 13. Its bounds keep the map on that single tile.",
			"Register MapboxVectorLayer with the olProxy plugin and install the optional ol-mapbox-style peer. Match transform selectors to IDs in your own style.",
		],
	},
	{
		slug: "16-maker-fair-floor-plan",
		title: "Two floors of a maker fair",
		summary:
			"Zoom into the workshops, then change floors without losing your place on the plan.",
		featureFocus: "Switch between floor plans",
		packages: ["@mapsight/ui", "@mapsight/core"],
		apis: [
			"ImageStaticSource",
			"ImageLayer",
			"useLayerVisibility",
			"isBaseLayer",
		],
		tags: ["indoor", "floor plan", "SVG", "basemap"],
		scaffoldNotes: [
			"Register ImageLayer and ImageStaticSource. Give each floor the same projected imageExtent so the plans stay aligned.",
			"The two room grids use an illustrative extent. Supply surveyed bounds for a georeferenced venue.",
		],
	},
	{
		slug: "17-canal-overlay-opacity",
		vectorStyles: ["common", "simplestyle"],
		title: "A canal through the city",
		summary:
			"Fade a proposed canal and meadow over the street map to see which blocks the project would touch.",
		featureFocus: "Adjust layer opacity",
		packages: ["@mapsight/ui", "@mapsight/core"],
		apis: [
			"useMapActions",
			"setLayerOption",
			"features",
			"MapOverlayTopLeft",
		],
		tags: ["planning", "opacity", "comparison", "overlay"],
		scaffoldNotes: [
			"Keep related geometry in one layer and initialize options.opacity between 0 and 1.",
			"Call setLayerOption with the layer id and an opacity between 0 and 1.",
		],
	},
	{
		slug: "18-wmts-tile-grid",
		title: "Inside a tile matrix",
		summary:
			"Pan or zoom to inspect tile addresses, then turn off the grid to see the streets beneath it.",
		featureFocus: "Inspect a WMTS tile grid",
		packages: ["@mapsight/ui", "@mapsight/core"],
		apis: [
			"wmtsCapabilitiesToLayers",
			"WMTSSource",
			"TileDebugSource",
			"useLayerVisibility",
		],
		tags: ["WMTS", "OGC", "tiles", "GetCapabilities", "debug"],
		scaffoldNotes: [
			"Replace the sample XML with your own WMTS capabilities. Register WMTSSource before adding the returned definition.",
			"The default debug grid matches the sample’s 256-pixel Web Mercator tiles. Other matrix sets may need their own tile grid.",
		],
	},
	{
		slug: "19-market-layer-badges",
		title: "Breakfast or supper?",
		summary:
			"Choose a market shift by its opening hours. Each layer switch carries a time badge matching its map markers.",
		featureFocus: "Add badges to layer controls",
		packages: ["@mapsight/ui", "@mapsight/traffic-style"],
		apis: ["LayerSwitcher", "renderEntryEnd", "MapOverlayTopLeft"],
		tags: ["market", "layer switcher", "badges", "opening hours"],
		scaffoldNotes: [
			"Mount LayerSwitcher in an overlay slot and render a small badge for each layer ID through renderEntryEnd.",
			"Hide the basemap entry with visibleInLayerSwitcher so only the two shifts are offered.",
		],
	},
	{
		slug: "20-zoom-dependent-platforms",
		title: "From stations to platforms",
		summary:
			"Zoom in one step to replace station badges with individual platform numbers and letters.",
		featureFocus: "Switch layers at a zoom threshold",
		packages: ["@mapsight/ui", "@mapsight/traffic-style"],
		apis: ["features", "minResolution", "maxResolution", "useMapView"],
		tags: ["transit", "zoom", "resolution", "visibility"],
		scaffoldNotes: [
			"Set minResolution on the overview and maxResolution on the detail layer to the same value. The latter is exclusive.",
			"Read the exact view resolution for the hint, since a rounded zoom can change before the layers switch.",
		],
	},
	{
		slug: "103-marathon-layer-groups",
		title: "A race for runners and fans",
		summary:
			"Open the spectator layers to find the drum band and grandstand. Each heading shows how many layers are visible.",
		featureFocus: "Collapse layer groups with live counts",
		packages: ["@mapsight/ui", "@mapsight/traffic-style"],
		apis: [
			"LayerSwitcher",
			"splitBaseLayers",
			"collapsibleGroups",
			"group",
		],
		tags: ["groups", "layer switcher", "visibility", "marathon"],
		scaffoldNotes: [
			"Give each overlay a group in its metadata. Enable both splitBaseLayers and collapsibleGroups in the switcher configuration.",
			"Groups with no visible layers start collapsed. The heading controls the list of switches independently of layer visibility.",
		],
	},
	{
		slug: "104-bridge-route-order",
		vectorStyles: ["common", "simplestyle"],
		title: "Two routes, one bridge",
		summary:
			"Choose which route draws on top where the river and hill routes share a bridge.",
		featureFocus: "Change layer drawing order",
		packages: ["@mapsight/ui", "@mapsight/core"],
		apis: [
			"features",
			"zIndex",
			"useMapActions",
			"setLayerOption",
			"MapOverlayTopLeft",
		],
		tags: ["z-index", "layer order", "routes", "simplestyle"],
		scaffoldNotes: [
			"Give the orange layer a fixed zIndex of 2. Move the blue layer above or below it by setting its zIndex to 3 or 1.",
			"Both routes use the same coordinates on the bridge and an opaque stroke so the upper layer is easy to identify.",
		],
	},
];
