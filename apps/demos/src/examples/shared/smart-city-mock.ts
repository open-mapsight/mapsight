import type {
	BucketMetric,
	Resolution,
	StationType,
	StationTypeSummary,
} from "@mapsight/count-aggregator-api";

// Synthetic measurements shared by the gallery's Vite server and static service worker.
export const SMART_CITY_API = "/mock/smart-city";

type Sensor = {
	id: number;
	type: StationType;
	name: string;
	position: [number, number];
	base: number;
	offline?: boolean;
};

const pier: [number, number] = [10.512, 52.299];
const bridge: [number, number] = [10.525, 52.275];
const alteWaage: [number, number] = [10.5174, 52.2665];
const ringWest: [number, number] = [10.5062, 52.2678];
const north: [number, number] = [10.524, 52.284];

const sensors: Sensor[] = [
	{
		id: 1,
		type: "bicycleSensorTotal",
		name: "P+R Nord — Radweg West",
		position: [10.526, 52.285],
		base: 1420,
	},
	{
		id: 2,
		type: "bicycleSensorTotal",
		name: "P+R Nord — Ringweg Ost",
		position: [10.533, 52.283],
		base: 980,
	},
	{
		id: 3,
		type: "bicycleSensorTotal",
		name: "Ringgleis West",
		position: [10.503, 52.266],
		base: 2150,
	},
	{
		id: 201,
		type: "peopleCount",
		name: "Bohlweg Promenade",
		position: [10.5284, 52.2646],
		base: 1850,
	},
	{
		id: 202,
		type: "peopleCount",
		name: "Schlossplatz Arcade",
		position: [10.532, 52.261],
		base: 2400,
	},
	{
		id: 203,
		type: "peopleCount",
		name: "Kohlmarkt Passage",
		position: [10.5217, 52.2627],
		base: 1420,
		offline: true,
	},
	{
		id: 204,
		type: "peopleCount",
		name: "Hagenmarkt",
		position: [10.526, 52.269],
		base: 1620,
	},
	{
		id: 71,
		type: "airQualityIndex",
		name: "Alte Waage",
		position: alteWaage,
		base: 2,
	},
	{
		id: 72,
		type: "airQualityNO2",
		name: "Alte Waage",
		position: alteWaage,
		base: 28,
	},
	{
		id: 73,
		type: "airQualityPM10",
		name: "Alte Waage",
		position: alteWaage,
		base: 19,
	},
	{
		id: 74,
		type: "airQualityIndex",
		name: "Ring West",
		position: ringWest,
		base: 3,
	},
	{
		id: 75,
		type: "airQualityNO2",
		name: "Ring West",
		position: ringWest,
		base: 41,
	},
	{
		id: 76,
		type: "airQualityPM10",
		name: "Ring West",
		position: ringWest,
		base: 31,
	},
	{
		id: 301,
		type: "weatherWindDirection",
		name: "Harbor Pier",
		position: pier,
		base: 245,
	},
	{
		id: 302,
		type: "weatherWindSpeed",
		name: "Harbor Pier",
		position: pier,
		base: 24,
	},
	{
		id: 303,
		type: "weatherWindSpeedMax",
		name: "Harbor Pier",
		position: pier,
		base: 42,
	},
	{
		id: 304,
		type: "weatherWindDirection",
		name: "Oker Bridge",
		position: bridge,
		base: 215,
	},
	{
		id: 305,
		type: "weatherWindSpeed",
		name: "Oker Bridge",
		position: bridge,
		base: 18,
	},
	{
		id: 306,
		type: "weatherWindSpeedMax",
		name: "Oker Bridge",
		position: bridge,
		base: 33,
	},
	{
		id: 401,
		type: "waterLevelSurface",
		name: "Oker Gauge North",
		position: north,
		base: 162,
	},
	{
		id: 402,
		type: "waterLevelSurface",
		name: "Oker Gauge South",
		position: [10.521, 52.248],
		base: 148,
	},
	{
		id: 404,
		type: "waterTemp",
		name: "Oker Gauge North",
		position: north,
		base: 14.5,
	},
	{
		id: 501,
		type: "weatherRain",
		name: "North Station",
		position: [10.531, 52.287],
		base: 4.8,
	},
	{
		id: 502,
		type: "weatherLightnings",
		name: "Lightning mast",
		position: [10.545, 52.279],
		base: 9,
	},
	{
		id: 503,
		type: "weatherLightingDistance",
		name: "Lightning mast",
		position: [10.545, 52.279],
		base: 11.4,
	},
];

function stationType(
	type: StationType,
	label: string,
	unit: string | null,
	aggregation: [BucketMetric, ...BucketMetric[]],
	supportedResolutions: Resolution[],
): StationTypeSummary {
	const category = type.startsWith("airQuality")
		? "Air quality"
		: type.startsWith("water")
			? "Water"
			: type.startsWith("weather")
				? "Weather"
				: "Mobility";
	const defaultMetric = aggregation[0];
	return {
		type,
		label,
		defaultMetric,
		supportedResolutions,
		category: {id: category.toLowerCase(), label: category},
		station_count: sensors.filter((s) => s.type === type).length,
		metrics: [
			{
				id: type,
				label,
				unit,
				defaultMetric,
				aggregation,
				displayPrecision: unit && unit !== "°" ? 1 : 0,
			},
		],
	};
}

const stationTypes = [
	stationType(
		"bicycleSensorTotal",
		"Cyclists",
		null,
		["sum"],
		["daily", "hourly"],
	),
	stationType(
		"peopleCount",
		"Pedestrians",
		null,
		["sum"],
		["daily", "hourly"],
	),
	stationType(
		"airQualityIndex",
		"Air quality index",
		null,
		["mean"],
		["hourly"],
	),
	stationType(
		"airQualityNO2",
		"Nitrogen dioxide",
		"µg/m³",
		["mean"],
		["hourly"],
	),
	stationType(
		"airQualityPM10",
		"Particulate matter",
		"µg/m³",
		["mean"],
		["hourly"],
	),
	stationType(
		"weatherWindDirection",
		"Wind direction",
		"°",
		["last"],
		["15min"],
	),
	stationType("weatherWindSpeed", "Wind speed", "km/h", ["mean"], ["15min"]),
	stationType("weatherWindSpeedMax", "Peak gust", "km/h", ["max"], ["15min"]),
	stationType(
		"waterLevelSurface",
		"Water level",
		"cm",
		["mean", "min", "max"],
		["hourly", "daily"],
	),
	stationType("waterTemp", "Water temperature", "°C", ["mean"], ["hourly"]),
	stationType("weatherRain", "Rainfall", "mm", ["sum"], ["daily"]),
	stationType(
		"weatherLightnings",
		"Lightning strikes",
		null,
		["sum"],
		["hourly"],
	),
	stationType(
		"weatherLightingDistance",
		"Nearest strike",
		"km",
		["min"],
		["15min"],
	),
];

function dateTime(time: number) {
	return new Date(time).toISOString().slice(0, 19).replace("T", " ");
}

function properties(sensor: Sensor) {
	const meta = stationTypes.find((entry) => entry.type === sensor.type)!;
	return {
		id: `station-${sensor.id}`,
		originId: `BS-${sensor.id}`,
		name: sensor.name,
		type: sensor.type,
		typeLabel: meta.label,
		tags: [meta.category.label],
		tagGroups: {},
		hasData: !sensor.offline,
		lastDataAt: sensor.offline ? "" : new Date().toISOString(),
		countAggregatorStationId: sensor.id,
		countAggregatorType: sensor.type,
		unit: meta.metrics[0]?.unit ?? undefined,
		mapsightIconId: "fa-tower-broadcast/#0369a1",
	};
}

function stationFeatures(params: URLSearchParams) {
	const type = params.get("type");
	const flat = params.get("flat") === "true";
	const active = sensors.filter(
		(s) =>
			(!type || s.type === type) &&
			(!s.offline || params.get("includeEmpty") === "true"),
	);
	const hubs = [
		{
			ids: [71, 72, 73],
			type: "airQualityStation",
			icon: "fa-leaf-heart/#047857",
		},
		{
			ids: [74, 75, 76],
			type: "airQualityStation",
			icon: "fa-leaf-heart/#047857",
		},
		{
			ids: [304, 305, 306],
			type: "weatherStation",
			icon: "fa-cloud-sun/#b45309",
		},
		{
			ids: [301, 302, 303],
			type: "weatherStation",
			icon: "fa-cloud-sun/#b45309",
		},
		{ids: [401, 404], type: "waterLevelStation", icon: "fa-water/#0369a1"},
	];
	const features = active.flatMap((sensor) => {
		const hub = flat
			? undefined
			: hubs.find((h) => h.ids.includes(sensor.id));
		if (hub && hub.ids[0] !== sensor.id) return [];
		const props = properties(sensor);
		return [
			{
				type: "Feature",
				id: props.id,
				geometry: {type: "Point", coordinates: sensor.position},
				properties: hub
					? {
							...props,
							type: hub.type,
							countAggregatorType: hub.type,
							mapsightIconId: hub.icon,
							childStations: sensors
								.filter((s) => hub.ids.includes(s.id))
								.map(properties),
						}
					: props,
			},
		];
	});
	return {type: "FeatureCollection", features};
}

const hour = 3600_000;
const day = 24 * hour;
const stepByResolution: Record<string, number> = {
	"15min": hour / 4,
	hourly: hour,
	daily: day,
};

// A cumulative daily profile keeps each day’s hourly and quarter-hour counts additive.
const hourlyWeights = [
	1, 1, 1, 1, 2, 4, 9, 17, 24, 15, 11, 12, 14, 12, 12, 15, 19, 25, 20, 12, 8,
	6, 4, 2,
];
const totalWeight = hourlyWeights.reduce((a, b) => a + b, 0);

function count(sensor: Sensor, time: number, step: number) {
	const today = Math.floor(time / day);
	const weekday = new Date(time).getUTCDay();
	const weekend = weekday === 0 || weekday === 6;
	const scale = weekend ? 0.62 : 1;
	const total = Math.round(
		sensor.base * (scale + 0.13 * Math.sin(today * 1.73 + sensor.id)),
	);
	if (step === day) return total;

	const offset = (time % day) / hour;
	const index = Math.floor(offset);
	const weight = hourlyWeights[index]!;
	const start =
		hourlyWeights.slice(0, index).reduce((a, b) => a + b, 0) +
		(offset - index) * weight;
	const end = start + weight * (step / hour);
	return (
		Math.round((total * end) / totalWeight) -
		Math.round((total * start) / totalWeight)
	);
}

function sample(sensor: Sensor, time: number, step: number, age: number) {
	const round = (value: number) => Math.round(value * 10) / 10;
	const {type, base, id} = sensor;
	const wave = Math.sin((time / step) * 0.34 + id);
	let value = round(
		base * (1 + 0.22 * wave + 0.08 * Math.cos((time / step) * 1.7)),
	);
	switch (type) {
		case "peopleCount":
		case "bicycleSensorTotal":
			value = count(sensor, time, step);
			break;
		case "airQualityIndex":
			value = age === 0 ? base : Math.round(base + 0.85 * wave);
			break;
		case "weatherWindDirection":
			value = Math.round(base + 22 * wave);
			break;
		case "waterLevelSurface": {
			const phase = time / day + id * 0.25;
			value = round(
				base + 11 * Math.sin(phase * 0.84) + 4 * Math.cos(phase * 2.2),
			);
			break;
		}
		case "weatherLightnings":
			value = Math.round(
				2 * base * Math.exp(-((age - 2) ** 2) / 4) +
					base * Math.exp(-((age - 15) ** 2) / 7),
			);
			break;
		case "weatherLightingDistance":
			value = round(3 + 0.12 * (age - 8) ** 2 + wave);
			break;
		case "weatherRain":
			value = round(
				base *
					Math.max(
						0,
						0.8 + Math.cos(age * 0.94) + Math.sin(age * 2.8),
					),
			);
			break;
	}
	const spread = type === "waterLevelSurface" ? (step === day ? 6 : 1.5) : 0;
	return {
		datetime: dateTime(time),
		value,
		sum: value,
		mean: value,
		last: value,
		min: round(value - spread),
		max: round(value + spread),
	};
}

function json(body: unknown, status = 200) {
	return {
		status,
		headers: {"Content-Type": "application/json; charset=utf-8"},
		body: JSON.stringify(body),
	};
}

/** Resolve only the gallery's endpoints so existing Count Aggregator fixtures keep their original IDs. */
export function resolveSmartCityMock(url: URL) {
	if (!url.pathname.startsWith(`${SMART_CITY_API}/`)) return null;
	const path = url.pathname.slice(SMART_CITY_API.length);
	const query = url.searchParams;
	if (path === "/station-types") return json({data: stationTypes});
	if (path === "/stations.geojson") return json(stationFeatures(query));

	const [, type, operation] = path.split("/");
	const stations = sensors.filter((s) => s.type === type);
	if (operation === "stations") {
		const available = stations.filter(
			(s) => !s.offline || query.get("includeEmpty") === "true",
		);
		return json({
			data: available.map((sensor) => ({
				id: sensor.id,
				type,
				name: sensor.name,
				label: sensor.name,
				origin_id: properties(sensor).originId,
				status: null,
				hasData: !sensor.offline,
				lastDataAt: sensor.offline ? null : dateTime(Date.now()),
			})),
		});
	}

	const last = path.match(/^\/[^/]+\/(?:(\d+)\/)?last-values\/(\w+)$/);
	const range = path.match(
		/^\/[^/]+\/values\/(\d{4}-\d{2}-\d{2})\/(\d{4}-\d{2}-\d{2})\/(\w+)$/,
	);
	const raw = operation === "raw-values";
	const resolution = raw ? "15min" : (range?.[3] ?? last?.[2]);
	const step = resolution && stepByResolution[resolution];
	if (!step) return json({message: "Unknown route or resolution"}, 404);

	const ids = (last?.[1] ?? query.get("stationIds") ?? "")
		.split(",")
		.map(Number);
	const selected = stations.filter((s) => ids.includes(s.id));
	if (!selected.length) return json({message: "Unknown station"}, 404);

	const now = Math.floor(Date.now() / step) * step;
	const from = range?.[1] ?? query.get("from");
	const to = range?.[2] ?? query.get("to");
	const end = to ? Math.min(Date.parse(to) + day - step, now) : now;
	const limit = Math.min(
		500,
		Math.max(1, Number(query.get("limit") ?? (raw ? 50 : 24))),
	);
	const start = from ? Date.parse(from) : end - (limit - 1) * step;
	if (!Number.isFinite(start + end + limit))
		return json({message: "Invalid time window"}, 400);

	const descending = raw && query.get("order") !== "asc";
	const metrics = raw
		? ["value"]
		: (query.get("metrics") ?? "value").split(",");
	const lines = [["timestamp", "station", ...metrics].join(";")];
	const csv = query.get("format") === "csv";
	const series = selected.map((sensor) => {
		const values = [];
		for (let i = 0; !sensor.offline && i < (range ? 10_000 : limit); i++) {
			const time = descending ? end - i * step : start + i * step;
			if (time < start || time > end) break;
			const age = (now - time) / step;
			if (
				resolution === "hourly" &&
				(sensor.id === 401 || sensor.id === 202) &&
				(age === 4 || age === 5)
			)
				continue;
			const point = sample(sensor, time, step, age);
			values.push(
				raw ? {datetime: point.datetime, value: point.value} : point,
			);
			if (csv)
				lines.push(
					[
						point.datetime,
						sensor.name,
						...metrics.map((m) => point[m as keyof typeof point]),
					].join(";"),
				);
		}
		return {
			id: sensor.id,
			stationId: properties(sensor).originId,
			values,
			resolution,
			fromDateTime: dateTime(start),
			toDateTime: dateTime(end),
			lastDateTime: dateTime(end),
		};
	});

	if (csv)
		return {
			status: 200,
			headers: {
				"Content-Type": "text/csv; charset=utf-8",
				"Content-Disposition":
					'attachment; filename="measurements.csv"',
			},
			body: `${lines.join("\n")}\n`,
		};
	return json(
		last?.[1]
			? series[0]
			: Object.fromEntries(series.map((s) => [s.id, s])),
	);
}
