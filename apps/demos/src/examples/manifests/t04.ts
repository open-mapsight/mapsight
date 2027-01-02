import type {ExampleInfo} from "../shared/types.ts";

const packages = [
	"@mapsight/ui",
	"@mapsight/lib-ol",
	"@mapsight/vector-style-compiler",
];
export const t04Examples: readonly ExampleInfo[] = [
	{
		slug: "31-courtyard-3d-campus",
		vectorStyles: ["campus"],
		title: "Courtyards in 3D",
		summary:
			"Explore four campus buildings with open courtyards. Select a roof to check the floor count.",
		featureFocus: "Extrude polygons with courtyards",
		packages,
		apis: [
			"interactiveFeatures",
			"extrusionRoof",
			"extrusionLitWalls",
			"extrusionShadedWalls",
		],
		tags: ["3d", "courtyards", "buildings", "polygon"],
		scaffoldNotes: [
			"Use the first ring for the footprint and a reversed inner ring for the courtyard.",
			"Apply the same height to each roof and wall pass. Each floor adds 14 projected map units for a visible effect.",
		],
	},
	{
		slug: "32-3d-prism-choropleth",
		vectorStyles: ["prisms"],
		title: "Solar output in 3D",
		summary:
			"Adjust the height scale to compare the daily output of six solar arrays. At zero, the map becomes flat.",
		featureFocus: "Scale prism heights from feature data",
		packages: [...packages, "@mapsight/core"],
		apis: [
			"useMapActions",
			"setLayerStyle",
			"extrusion-height",
			"attr(--env-heightScale)",
			"calc",
		],
		tags: ["3d", "solar", "prisms", "slider"],
		scaffoldNotes: [
			"Set heightScale on the layer style and multiply it by solarKwh in the stylesheet.",
			"Zero height keeps the original footprint and skips the wall passes. Zoom to level 13 or higher for the labels.",
		],
	},
	{
		slug: "33-oneway-bikeway-arrows",
		vectorStyles: ["bikeway"],
		title: "One-way cycle lanes",
		summary:
			"Follow the white arrows from each circular starting point. Select a lane to highlight its route.",
		featureFocus: "Place arrowheads along line segments",
		packages,
		apis: [
			"interactiveFeatures",
			"firstVertex",
			"intermediateSegmentEnds",
			"regularShape",
		],
		tags: ["cycling", "direction", "arrows", "line"],
		scaffoldNotes: [
			"Use firstVertex for the origin and intermediateSegmentEnds for each bend.",
			"Give the triangle a quarter turn so it points right before Mapsight rotates it along the route.",
		],
	},
	{
		slug: "34-festival-crowd-flow-perimeter",
		vectorStyles: ["perimeter"],
		title: "Festival walking loops",
		summary:
			"Compare the walking directions around four festival areas. The two southern loops run in reverse.",
		featureFocus: "Show direction around polygon rings",
		packages,
		apis: [
			"interactiveFeatures",
			"segmentEnds",
			"regularShape",
			"attr(name)",
		],
		tags: ["festival", "perimeter", "polygon", "direction"],
		scaffoldNotes: [
			"Close each ring by repeating its first coordinate at the end.",
			"The sample keeps the original ring order. Reversing it flips the route direction.",
		],
	},
	{
		slug: "35-simplestyle-polygon-emphasis",
		vectorStyles: ["simplestyle"],
		title: "Bring faint zones into focus",
		summary:
			"Hover over the heritage district or tap to select it. Watch the outline thicken and the indigo fill appear.",
		featureFocus: "Emphasize Simplestyle zones on selection",
		packages: [...packages, "@mapsight/traffic-style"],
		apis: [
			"interactiveFeatures",
			"polygonInteractionEmphasis",
			"simplestyle.paint",
		],
		tags: ["simplestyle", "zoning", "polygon", "selection"],
		scaffoldNotes: [
			"Include simplestyle.paint to read stroke, stroke-width, stroke-opacity, fill and fill-opacity from each feature.",
			"Include the traffic-style interaction mixin after the base paints. It sets minimum fill opacity to 20% on hover and 35% on selection.",
		],
	},
	{
		slug: "36-meter-true-coverage-rings",
		vectorStyles: ["coverage"],
		title: "Antenna reach at any zoom",
		summary:
			"Zoom around five antennas. Each ring grows on screen while keeping its ground radius approximately constant.",
		featureFocus: "Size point symbols in metres",
		packages,
		apis: [
			"getPointResolution",
			"circle-radius",
			"attr(--env-resolution)",
			"calc",
		],
		tags: ["coverage", "distance", "resolution", "web-mercator"],
		scaffoldNotes: [
			"Use OpenLayers getPointResolution at each antenna to account for local Web Mercator scale.",
			"Divide the projected radius by the map resolution to get pixels. Zoom is capped at 15 to bound symbol size.",
		],
	},
	{
		slug: "37-curved-alpine-trail-labels",
		vectorStyles: ["trails"],
		title: "Labels along alpine trails",
		summary:
			"Trace a ridge trail, a stream and two contours on a sample hiking map near Innsbruck.",
		featureFocus: "Curve labels along paths",
		packages,
		apis: ["mapView", "text-placement", "text-text", "env.zoom"],
		tags: ["labels", "trails", "contours", "line"],
		scaffoldNotes: [
			"Set text-placement to line in the label group and draw a white text stroke for contrast.",
			"Named paths appear from zoom 12 and contour values from zoom 13. The lines are illustrative.",
		],
	},
	{
		slug: "38-zero-reload-env-theme-switcher",
		vectorStyles: ["themed"],
		title: "Three palettes for one network",
		summary:
			"Switch between Lagoon, Blueprint and Midnight to redraw the same service areas, link and three nodes.",
		featureFocus: "Switch palettes with layer variables",
		packages: [...packages, "@mapsight/core"],
		apis: [
			"useMapActions",
			"setLayerStyle",
			"attr(--env-ink)",
			"attr(--env-area)",
			'[env|theme="Blueprint"]',
		],
		tags: ["themes", "network", "layer", "style"],
		scaffoldNotes: [
			"Pass the style name and palette together in setLayerStyle. The action replaces the layer’s style object.",
			"Use environment attributes for colours and a theme selector for the dashed pattern.",
		],
	},
	{
		slug: "39-compound-workzone-geometry-collection",
		vectorStyles: ["workzone"],
		title: "One closure, four geometries",
		summary:
			"Select the work zone, its detour or either gate. Each part opens the same bridge incident.",
		featureFocus: "Style parts of a GeometryCollection",
		packages,
		apis: [
			"interactiveFeatures",
			"GeometryCollection",
			"geometryCollectionTypeIndex",
			'[geometry|type="Point"]',
		],
		tags: ["geometry-collection", "workzone", "detour", "selection"],
		scaffoldNotes: [
			"Put the polygon, line and both points inside one GeoJSON feature.",
			"geometryCollectionTypeIndex counts siblings of the same type from zero. Keep the entry point before the exit.",
		],
	},
	{
		slug: "40-ev-supercharger-tariff-badges",
		vectorStyles: ["evHubs"],
		title: "Peak and off-peak charging rates",
		summary:
			"Switch rates to compare six charging stations. Purple hexagons mark chargers rated at 150 kW or more.",
		featureFocus: "Calculate price labels from properties",
		packages: [...packages, "@mapsight/core"],
		apis: ["updateFeatureProperty", "plain", "text-text", "calc"],
		tags: ["ev", "tariffs", "labels", "live-updates"],
		scaffoldNotes: [
			"Give every charging point a stable ID so updateFeatureProperty can target it.",
			"The price expression divides cents by 100 and keeps two decimals. A separate label shows the fixed power rating.",
		],
	},
	{
		slug: "107-compass-bearings",
		vectorStyles: ["bearings"],
		title: "Helicopters over the city",
		summary:
			"Turn the red helicopter’s heading arrow with the slider. The degree reading below it stays upright.",
		featureFocus: "Rotate symbols by compass bearing",
		packages: [...packages, "@mapsight/core"],
		apis: [
			"updateFeatureProperty",
			"text-rotation",
			"text-rotateWithView",
			"attr(heading)",
		],
		tags: ["rotation", "bearing", "heading", "point", "arrows"],
		scaffoldNotes: [
			"The arrow points north at zero. Multiply the heading in degrees by π and divide by 180 for a clockwise rotation in radians.",
			"Keep the degree reading in a separate style group so only the arrow rotates.",
		],
	},
	{
		slug: "108-overlapping-tram-lines",
		vectorStyles: ["trams"],
		title: "Three trams, one shared track",
		summary:
			"Select T1 or T2 at its western terminus to trace the line through the shared section of track.",
		featureFocus: "Raise selected routes above overlaps",
		packages,
		apis: [
			"interactiveFeatures",
			"zIndex",
			'[state="select"]',
			"firstVertex",
		],
		tags: ["tram", "routes", "selection", "overlap", "draw order"],
		scaffoldNotes: [
			"Draw a white outline at zIndex 1 and a narrower colored line at 2. Raise both to 3 and 4 when selected.",
			"Label the first vertex of each route at 5 so the terminus remains visible above the lines.",
		],
	},
];
