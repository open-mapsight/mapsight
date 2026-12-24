import type {ExampleInfo} from "../shared/types.ts";

const countPackages = [
	"@mapsight/count-aggregator-ui",
	"@mapsight/count-aggregator-api",
];
const mapPackages = [
	...countPackages,
	"@mapsight/core",
	"@mapsight/ui",
	"@mapsight/traffic-style",
];

export const t06Examples: readonly ExampleInfo[] = [
	{
		slug: "51-bike-pedestrian-counter-drawer",
		title: "Compare bicycle and pedestrian counters",
		summary:
			"Pick a counter, inspect its daily counts and open a comparison drawer with that station already selected.",
		featureFocus: "Open a comparison from a map feature",
		packages: mapPackages,
		apis: [
			"createSmartCityMetricsPartialContentPlugin",
			"COUNT_AGGREGATOR_DATA_VIEW_REQUEST_EVENT",
			"CountAggregatorWizard",
		],
		tags: [
			"counters",
			"cycling",
			"pedestrians",
			"wizard",
			"feature-details",
		],
		scaffoldNotes: [
			"The metric link emits a cancelable event. Call preventDefault() to handle it inside the map.",
			"Pass the requested station type and IDs to the wizard. Both counter types use the stepped layout.",
		],
	},
	{
		slug: "52-uba-air-quality-index-map",
		title: "Air quality on the UBA scale",
		summary:
			"Compare two stations using the five German air quality bands. Open a marker for hourly index, NO₂ and PM10 readings.",
		featureFocus: "Share air quality bands across a map",
		packages: mapPackages,
		apis: [
			"AIR_QUALITY_INDEX_BANDS",
			"airQualityIndexBandColor",
			"airQualityIndexBandLabel",
			"createSmartCityMetricsPartialContentPlugin",
		],
		tags: ["air-quality", "UBA", "LQI", "PM10", "NO2", "legend"],
		scaffoldNotes: [
			"Supply a precomputed index band from 1 to 5. The helpers assign colors and labels to the index.",
			"Use airQualityIndex for the badge and separate station IDs for pollutant concentrations.",
		],
	},
	{
		slug: "53-harbor-wind-compass-telemetry",
		title: "Wind at the harbor and bridge",
		summary:
			"Select a weather mast to read the wind direction on a compass alongside speed and gust charts.",
		featureFocus: "Display wind direction on a compass",
		packages: mapPackages,
		apis: [
			"createSmartCityMetricsPartialContentPlugin",
			"weatherWindDirection",
			"weatherWindSpeed",
			"weatherWindSpeedMax",
		],
		tags: ["weather", "wind", "compass", "feature-details"],
		scaffoldNotes: [
			"The weatherWindDirection widget expects degrees clockwise from north.",
			"Each mast has three sensor IDs. The widgets request 96 quarter-hour readings per sensor.",
		],
	},
	{
		slug: "54-hydrology-single-page-analyzer",
		title: "Oker river level comparison",
		summary:
			"Compare minimum, mean and maximum water levels at two gauges. Change the time range or resolution to redraw the chart.",
		featureFocus: "Compare minimum, mean and maximum levels",
		packages: countPackages,
		apis: [
			"CountAggregatorWizard",
			"uiVariant",
			"defaultChartMetrics",
			"comparisonTooltip",
		],
		tags: ["water", "hydrology", "metrics", "time-series", "wizard"],
		scaffoldNotes: [
			"Choose metrics supported by the station metadata. Each selected gauge produces a separate series for each metric.",
			"The single-page layout keeps controls and results together. The chart leaves gaps where hourly readings are missing.",
		],
	},
	{
		slug: "55-severe-weather-overview-wall",
		title: "Storm watch dashboard",
		summary:
			"Read lightning counts, nearest strike distance and rainfall at different time scales. Download each chart’s data as CSV.",
		featureFocus: "Set a time window for each chart",
		packages: countPackages,
		apis: ["OverviewChartPanel", "OverviewChartConfig", "useStations"],
		tags: ["weather", "lightning", "rain", "charts", "CSV"],
		scaffoldNotes: [
			"Give each panel a station type, IDs, resolution and sample limit. The panel builds the matching CSV link.",
			"The API spells its distance station type weatherLightingDistance.",
		],
	},
	{
		slug: "56-sensor-fleet-anomaly-monitor",
		title: "Find gaps in pedestrian counts",
		summary:
			"Check four counters for missing hourly readings. The map distinguishes complete coverage, partial data and silent sensors.",
		featureFocus: "Find silent sensors and missing readings",
		packages: [...mapPackages, "@tanstack/react-query"],
		apis: [
			"createCountAggregatorClient",
			"count-aggregator.public.stations.geojson",
			"getLastValues",
			"includeEmpty",
		],
		tags: ["sensor-health", "missing-data", "GeoJSON", "pedestrians"],
		scaffoldNotes: [
			"Use flat and includeEmpty to keep each counter on the map even when it has no readings.",
			"Join the hourly series by countAggregatorStationId. Count received samples before summing pedestrian counts.",
		],
	},
	{
		slug: "57-park-and-ride-multimodal-board",
		title: "Two cycle paths to one park and ride",
		summary:
			"Two counters share the name P+R Nord. See how section names distinguish the west and east paths on a seven-day chart.",
		featureFocus: "Distinguish stations with the same name",
		packages: mapPackages,
		apis: [
			"buildStationLabels",
			"sectionDescription",
			"OverviewChartPanel",
			"chartColors",
		],
		tags: ["cycling", "park-and-ride", "station-labels", "comparison"],
		scaffoldNotes: [
			"Provide a distinct sectionDescription for each counter that shares a label.",
			"Keep station IDs and marker colors in the same order as the chart palette.",
		],
	},
	{
		slug: "58-headless-civic-open-data-kiosk",
		title: "Bicycle counts in a custom data kiosk",
		summary:
			"Choose counters, switch between daily totals and raw 15-minute samples, then download the displayed readings.",
		featureFocus: "Export raw or daily readings with hooks",
		packages: [...countPackages, "@tanstack/react-query"],
		apis: [
			"@mapsight/count-aggregator-ui/headless",
			"useLastValues",
			"useRawValues",
			"buildRawValuesCsvExportUrl",
		],
		tags: ["headless", "open-data", "raw-values", "CSV", "cycling"],
		scaffoldNotes: [
			"Wrap the headless provider in QueryClientProvider and load the station types before configuring the app.",
			"Use matching station IDs and limits for the active hook and export URL. The example uses its own table styling.",
		],
	},
	{
		slug: "59-whitelabel-themed-portal-embed",
		title: "A cycling portal in two languages",
		summary:
			"Try four municipal color palettes and switch between English and German while using the same bicycle counter wizard.",
		featureFocus: "Switch chart themes and languages",
		packages: countPackages,
		apis: [
			"smartCityCountAggregatorTheme",
			"CountAggregatorShell",
			"CountAggregatorLocale",
			"chartColors",
		],
		tags: ["white-label", "theme", "locale", "i18n", "embed"],
		scaffoldNotes: [
			"Pass a theme to CountAggregatorShell to scope the control and chart colors.",
			"Set the locale on the app configuration. Station names come from the data source.",
		],
	},
	{
		slug: "60-grouped-container-stations-metrics",
		title: "Multiple sensors at one station",
		summary:
			"Select an air, wind or water station to see all its measurements together. Each site has one marker for its child sensors.",
		featureFocus: "Group sensor readings by location",
		packages: [...mapPackages, "@tanstack/react-query"],
		apis: [
			"count-aggregator.public.stations.geojson",
			"childStations",
			"selectedFeatureSelector",
			"mountSmartCityMetrics",
		],
		tags: [
			"grouped-stations",
			"sensors",
			"GeoJSON",
			"metrics",
			"selection",
		],
		scaffoldNotes: [
			"Request grouped GeoJSON and use each child’s countAggregatorType and countAggregatorStationId for its placeholder.",
			"Mount the widgets after React renders the placeholders. Release their roots when the panel changes or closes.",
		],
	},
	{
		slug: "111-sensor-interval-directory",
		title: "Which sensors report every 15 minutes?",
		summary:
			"Filter a city sensor catalog by reporting interval. See the matching measurements, units and station counts grouped by category.",
		featureFocus: "Filter station types by reporting interval",
		packages: [...countPackages, "@tanstack/react-query"],
		apis: [
			"useStationTypes",
			"supportedResolutions",
			"groupStationTypesByCategory",
			"resolveStationTypeDisplay",
		],
		tags: ["catalog", "metadata", "categories", "resolution"],
		scaffoldNotes: [
			"The station types endpoint supplies each measurement’s supported resolutions and station count. The catalog does not need to fetch individual readings.",
			"Filter before grouping to leave out categories with no matching measurements.",
		],
	},
	{
		slug: "112-missing-hourly-readings",
		title: "The two missing hours at Schlossplatz",
		summary:
			"Compare a line that stops at missing measurements with one that connects the surrounding readings. The pedestrian count stays unchanged.",
		featureFocus: "Break a chart line at missing readings",
		packages: countPackages,
		apis: [
			"TimeSeriesChart",
			"breakAtGaps",
			"useLastValues",
			"prepareChartValues",
		],
		tags: ["charts", "missing-data", "pedestrians", "time-series"],
		scaffoldNotes: [
			"Pass the same hourly resolution to useLastValues and TimeSeriesChart so the chart can identify missing hours.",
			"Disabling breakAtGaps changes the line drawing only. The underlying data contains no estimates for the missing readings.",
		],
	},
];
