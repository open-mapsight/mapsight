import type {ExampleInfo} from "../shared/types.ts";

const iconPackages = ["@mapsight/ui", "@mapsight/traffic-style"];
const interactivePackages = [...iconPackages, "@mapsight/core"];

export const t03Examples: readonly ExampleInfo[] = [
	{
		slug: "21-rapid-transit-line-badges",
		title: "Next departures by transit line",
		summary:
			"Match each two-character line badge to a stop in the legend. The caption shows the wait for the next departure.",
		featureFocus: "Turn short labels into transit badges",
		packages: iconPackages,
		apis: ["mapsightIconId", "MapsightIcon", "markerCaption"],
		tags: ["transit", "badges", "captions", "legend"],
		scaffoldNotes: [
			"Combine a one- or two-character alphanumeric label with a fill color, as in U4/#facc15.",
			"Use the same ID in MapsightIcon and on the point to keep the legend in sync.",
		],
	},
	{
		slug: "22-stvo-roadworks-sign-switcher",
		title: "Roadworks by shift",
		summary:
			"Switch between planned work, active repairs and a night shift to change three road signs together.",
		featureFocus: "Recolor traffic sign borders and fills",
		packages: interactivePackages,
		apis: ["mapsightIconId", "MapsightIcon", "updateFeatureProperty"],
		tags: ["roadworks", "traffic signs", "StVO", "colors"],
		scaffoldNotes: [
			"Use baustelle///#2563eb to override just the border. The two empty color slots preserve the fill and glyph.",
			"Apply the same suffix to the signal and closure signs to show the current shift.",
		],
	},
	{
		slug: "23-freight-clearance-tonnage",
		title: "Which bridges fit the truck?",
		summary:
			"Choose a van, box truck or semi. A red border marks each sample bridge where that vehicle exceeds a height or weight limit.",
		featureFocus: "Label height and weight restrictions",
		packages: interactivePackages,
		apis: ["height_restriction", "mass_restriction", "setData"],
		tags: ["bridges", "freight", "clearance", "weight", "StVO"],
		scaffoldNotes: [
			'Set type to "default" for restriction labels from zoom 12. The style adds m to heights and displays the weight string as supplied.',
			"The example compares the selected vehicle with each limit and sets the border color in the icon ID.",
		],
	},
	{
		slug: "24-ev-charging-parking-telemetry",
		title: "Parking and charging by time of day",
		summary:
			"Step through morning, noon and evening readings. The map shows free spaces at each site and a total across all four.",
		featureFocus: "Show availability on parking signs",
		packages: interactivePackages,
		apis: ["setData", "mapsightIconId", "markerCaptionColor"],
		tags: ["EV charging", "parking", "availability", "snapshots"],
		scaffoldNotes: [
			"Each sample holds one free-space count per site, in the same order as the sites array.",
			"Build the icon and caption from the same count, then replace the collection with one setData action.",
		],
	},
	{
		slug: "25-corridor-traffic2-los",
		title: "Rush hour at the junction",
		summary:
			"Turn rush hour off to clear the queues. Turn it back on to see how four traffic levels color the road segments.",
		featureFocus: "Color roads by level of service",
		packages: interactivePackages,
		apis: [
			"interactiveFeatures",
			"traffic2",
			"los",
			"updateFeatureProperty",
		],
		tags: ["traffic2", "LOS", "roads", "congestion", "LineString"],
		scaffoldNotes: [
			'Pass "traffic2" as the layer style and supply the los property as a string on each LineString.',
			"The checkbox changes only los. The road coordinates stay fixed.",
		],
	},
	{
		slug: "26-barrier-free-wide-composites",
		title: "Two symbols for accessible restrooms",
		summary:
			"Select the wide marker at Palace arcade to see the restroom and wheelchair symbols share one highlight.",
		featureFocus: "Combine two symbols in one wide marker",
		packages: iconPackages,
		apis: [
			"pictograms-fontawesome",
			"fa-restroom+fa-wheelchair",
			"MapsightIcon",
		],
		tags: ["accessibility", "Font Awesome", "composites", "legend"],
		scaffoldNotes: [
			"Import @mapsight/traffic-style/pictograms-fontawesome to register the bundled two-symbol icon.",
			"Set only height on MapsightIcon so the combined artwork keeps its full width.",
		],
	},
	{
		slug: "27-custom-pictogram-pack-composites",
		title: "Solar and battery symbols from SVG",
		summary:
			"Register a sun and a battery, then pair them on a single marker for a site with both solar generation and storage.",
		featureFocus: "Register custom SVG pictograms",
		packages: iconPackages,
		apis: ["registerPictograms", "PictogramGlyph", "composition"],
		tags: ["SVG", "pictograms", "solar", "composites"],
		scaffoldNotes: [
			"Use currentColor in the SVG fill and stroke so the glyphs inherit the icon foreground.",
			"Register the horizontal composition under its own ID before rendering any markers.",
		],
	},
	{
		slug: "28-live-symbology-contrast-studio",
		title: "Find a contrasting icon color",
		summary:
			"Choose a fill for the charging marker. Watch the foreground switch between black and white in four previews and on the map.",
		featureFocus: "Use automatic icon contrast",
		packages: interactivePackages,
		apis: [
			"formatMapsightIcon",
			"pickContrastForeground",
			"useMapsightIcon",
			"updateFeatureProperty",
		],
		tags: ["contrast", "icon variants", "palette", "charging"],
		scaffoldNotes: [
			"Supply just the background color to formatMapsightIcon. The pictogram picks the higher-contrast foreground.",
			"Each preview calls useMapsightIcon with the same ID and a different variant.",
		],
	},
	{
		slug: "29-layer-env-theming-ssr-svg",
		title: "One icon per city layer",
		summary:
			"Open the layer switcher to hide museums or parks. Each layer supplies its marker and the matching SVG legend symbol.",
		featureFocus: "Set default icons per layer",
		packages: iconPackages,
		apis: [
			"interactiveFeatures",
			"mapsightIconId",
			"uiIconSrc",
			"metaData",
		],
		tags: ["GeoJSON", "layer switcher", "SVG", "legend", "museums"],
		scaffoldNotes: [
			"Pass mapsightIconId in the style object for interactiveFeatures. It applies to points without their own icon ID.",
			'uiIconSrc(id, "plain") returns the SVG data URL and dimensions synchronously for the legend.',
		],
	},
	{
		slug: "30-extreme-weather-field-sensors",
		title: "A storm moves through town",
		summary:
			"Simulate a storm to see wind, rain, river and basin readings change. Each caption switches to white lettering with a dark red outline.",
		featureFocus: "Outline marker captions",
		packages: interactivePackages,
		apis: [
			"markerCaption",
			"markerCaptionColor",
			"markerCaptionHalo",
			"updateFeatures",
		],
		tags: ["weather", "sensors", "Font Awesome", "captions", "halo"],
		scaffoldNotes: [
			"Set markerCaptionColor for the lettering and markerCaptionHalo for its outline.",
			"Send all four features in one updateFeatures action. Keep the same IDs to replace the previous readings.",
		],
	},
	{
		slug: "105-pictogram-svg-picker",
		title: "A sign for the festival entrance",
		summary:
			"Choose a Font Awesome pictogram for the festival gate. Download the matching marker as an SVG for a printed sign.",
		featureFocus: "Export a catalog pictogram as SVG",
		packages: interactivePackages,
		apis: ["listPictogramIds", "uiIconSrc", "updateFeatureProperty"],
		tags: ["catalog", "Font Awesome", "SVG", "download", "icons"],
		scaffoldNotes: [
			"Import the Font Awesome pack before calling listPictogramIds. Filter the registered IDs by the fa- prefix.",
			'Pass the same ID to the marker and uiIconSrc. The "default" variant includes the frame in the SVG data URL.',
		],
	},
	{
		slug: "106-temporary-detour",
		title: "Around the market queue",
		summary:
			"Switch the blue detour between temporary and permanent. The red queue and both traffic signs stay in place.",
		featureFocus: "Mark temporary detours with dashes",
		packages: interactivePackages,
		apis: [
			"mapsightIconId",
			"isTemporaryRestriction",
			"updateFeatureProperty",
		],
		tags: ["traffic signs", "detour", "dashes", "LineString"],
		scaffoldNotes: [
			'Use "umleitung" and "stau" for line colors. Append a fill color to the same IDs for the two point symbols.',
			"Set isTemporaryRestriction on the detour line. Its coordinates stay fixed when the checkbox changes the dash pattern.",
		],
	},
];
