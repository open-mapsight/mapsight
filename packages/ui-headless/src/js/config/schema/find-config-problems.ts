import {z} from "zod";

import {findSimilarName} from "@mapsight/core/lib/helpers/findSimilarName";
import {
	knownSourceSchemas,
	layerMetaDataSchema,
} from "@mapsight/core/lib/map/schema";
import {type ConfigProblem, getConfigProblems} from "@mapsight/core/schema";

import * as c from "../constants/controllers";

type Path = PropertyKey[];
type UnknownObject = Record<string, unknown>;

const TOP_LEVEL_KEYS = Object.values(c);
const LAYER_KEYS = ["type", "options", "metaData", "group"];
const META_DATA_KEYS = Object.keys(layerMetaDataSchema.shape);

const coordinateSchema = z.array(z.number()).min(2);

const viewSchema = z
	.looseObject({
		center: coordinateSchema.nullable(),
		zoom: z.number().nullable(),
		minZoom: z.number().nullable(),
		maxZoom: z.number().nullable(),
		resolution: z.number().nullable(),
		rotation: z.number().nullable(),
	})
	.partial();

const featureSelectionSchema = z
	.looseObject({
		features: z.array(z.union([z.string(), z.number()])),
		max: z.number().nullable(),
	})
	.partial();

const isObject = (value: unknown): value is UnknownObject =>
	typeof value === "object" && value !== null && !Array.isArray(value);

const asObject = (value: unknown): UnknownObject =>
	isObject(value) ? value : {};

function checkSchema(schema: z.ZodType, value: unknown, path: Path) {
	const result = schema.safeParse(value);
	return result.success
		? []
		: getConfigProblems(result.error).map((problem) => ({
				...problem,
				path: [...path, ...problem.path],
			}));
}

/** Other keys can be meant for the host or a custom controller. */
function checkMisspelledKeys(
	value: UnknownObject,
	knownKeys: string[],
	path: Path,
): ConfigProblem[] {
	return Object.keys(value).flatMap((key) => {
		const similarKey = knownKeys.includes(key)
			? undefined
			: findSimilarName(key, knownKeys);
		return similarKey === undefined || similarKey in value
			? []
			: [
					{
						path: [...path, key],
						message: `This key is unknown. Did you mean "${similarKey}"?`,
					},
				];
	});
}

function checkFeatureSourceId(
	id: unknown,
	featureSources: UnknownObject,
	path: Path,
): ConfigProblem[] {
	if (typeof id !== "string" || id in featureSources) {
		return [];
	}
	const similarId = findSimilarName(id, Object.keys(featureSources));
	return [
		{
			path,
			message: `There is no feature source "${id}".${similarId ? ` Did you mean "${similarId}"?` : ""}`,
		},
	];
}

/** Settings for refreshing that have no effect, or not the expected one. */
function checkRefreshing(source: UnknownObject, path: Path): ConfigProblem[] {
	const {type, doRefresh, timer, pauseWhenHidden, staleAfter} = source;
	const interval =
		doRefresh === true && typeof timer === "number" && timer > 0
			? timer
			: undefined;
	const problems: ConfigProblem[] = [];

	if (pauseWhenHidden === true && interval === undefined) {
		problems.push({
			path: [...path, "pauseWhenHidden"],
			message:
				'This has no effect without "doRefresh" and "timer", because the source does not refresh.',
		});
	}
	if (type === "combined" && staleAfter !== undefined) {
		problems.push({
			path: [...path, "staleAfter"],
			message:
				"This has no effect here. Set it for the sources that this one combines.",
		});
	} else if (
		interval !== undefined &&
		typeof staleAfter === "number" &&
		staleAfter <= interval
	) {
		problems.push({
			path: [...path, "staleAfter"],
			message:
				'This has to be longer than "timer". Otherwise the data is out of date before each refresh.',
		});
	}
	return problems;
}

function checkLayer(
	layer: UnknownObject,
	featureSources: UnknownObject | undefined,
	path: Path,
): ConfigProblem[] {
	const source = asObject(asObject(layer.options).source);
	const sourcePath = [...path, "options", "source"];
	const problems = [
		...checkMisspelledKeys(layer, LAYER_KEYS, path),
		...checkMisspelledKeys(asObject(layer.metaData), META_DATA_KEYS, [
			...path,
			"metaData",
		]),
	];

	const schema =
		typeof source.type === "string" &&
		Object.hasOwn(knownSourceSchemas, source.type)
			? knownSourceSchemas[source.type]
			: undefined;
	if (schema) {
		problems.push(...checkSchema(schema, source, sourcePath));
	}

	if (source.type === "VectorFeatureSource" && isObject(source.options)) {
		const {featureSourceId, featureSourcesControllerName} = source.options;
		const idPath = [...sourcePath, "options", "featureSourceId"];
		if (featureSourceId === undefined) {
			problems.push({
				path: idPath,
				message: "Name the feature source that this layer shows.",
			});
		} else if (
			featureSources &&
			(featureSourcesControllerName ?? c.FEATURE_SOURCES) ===
				c.FEATURE_SOURCES
		) {
			problems.push(
				...checkFeatureSourceId(
					featureSourceId,
					featureSources,
					idPath,
				),
			);
		}
	}

	return problems;
}

/**
 * Finds probable mistakes that the config schema accepts, because the same
 * config could be right for a host with its own controllers or OpenLayers types.
 *
 * With `isPartial`, the config is an update of an existing state, so references
 * to feature sources and settings that depend on each other are not checked.
 */
export function findConfigProblems(
	config: unknown,
	{isPartial = false}: {isPartial?: boolean} = {},
): ConfigProblem[] {
	if (!isObject(config)) {
		return [];
	}

	const map = asObject(config[c.MAP]);
	const featureSources = asObject(config[c.FEATURE_SOURCES]);
	const problems = checkMisspelledKeys(config, TOP_LEVEL_KEYS, []);

	if (isObject(map.view)) {
		problems.push(...checkSchema(viewSchema, map.view, [c.MAP, "view"]));
	}

	for (const [id, layer] of Object.entries(asObject(map.layers))) {
		if (isObject(layer)) {
			problems.push(
				...checkLayer(layer, isPartial ? undefined : featureSources, [
					c.MAP,
					"layers",
					id,
				]),
			);
		}
	}

	for (const [id, source] of Object.entries(featureSources)) {
		if (!isObject(source)) {
			continue;
		}
		const path = [c.FEATURE_SOURCES, id];
		if (source.type === "xhr-json" && !source.url) {
			problems.push({
				path: [...path, "url"],
				message: 'A source of the type "xhr-json" needs a URL.',
			});
		}
		if (isPartial) {
			continue;
		}
		problems.push(...checkRefreshing(source, path));
		if (Array.isArray(source.featureSourceNames)) {
			problems.push(
				...source.featureSourceNames.flatMap((name, index) =>
					checkFeatureSourceId(name, featureSources, [
						...path,
						"featureSourceNames",
						index,
					]),
				),
			);
		}
	}

	for (const [id, selection] of Object.entries(
		asObject(config[c.FEATURE_SELECTIONS]),
	)) {
		problems.push(
			...checkSchema(featureSelectionSchema, selection, [
				c.FEATURE_SELECTIONS,
				id,
			]),
		);
	}

	if (!isPartial) {
		problems.push(
			...checkFeatureSourceId(
				asObject(config[c.FEATURE_LIST]).featureSource,
				featureSources,
				[c.FEATURE_LIST, "featureSource"],
			),
		);
	}

	return problems;
}
