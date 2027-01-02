import {z} from "zod";

import {type Options, optionsSchema} from "@/lib/helpers/schema";
import {FeatureInteractionNames} from "@/lib/map/lib/featureInteractionNames";

export const interactionsSelectionsSchema = z.partialRecord(
	z.enum(FeatureInteractionNames),
	z.string(),
);

export const layerMetaDataSchema = z.looseObject({
	title: z.string().optional(),
	group: z.string().optional(),
	isBaseLayer: z.boolean().optional(),
	/**
	 * Attribution for the layer. The `@mapsight/ui` chrome renders it as HTML
	 * today and as plain text once `future.v8_attributionText` is enabled (the
	 * only behavior in the next major). Use `dangerouslySetAttributionHtml` for
	 * markup.
	 */
	attribution: z.string().optional(),
	/**
	 * Attribution that the `@mapsight/ui` chrome always renders as HTML, with or
	 * without `future.v8_attributionText`. Must only contain trusted content. If
	 * a layer sets both fields, the chrome renders this one; `attribution` stays
	 * the plain-text form for consumers that render text. An empty string counts
	 * as not set, like an empty `attribution`.
	 */
	dangerouslySetAttributionHtml: z.string().optional(),
	legend: z.string().optional(),
	miniLegend: z.string().optional(),
	/** Optional thumbnail URL for compact base-layer entries in the layer switcher. */
	layerSwitcherPreviewUrl: z.string().optional(),
	lockedInLayerSwitcher: z.boolean().optional(),
	visibleInLayerSwitcher: z.boolean().optional(),
	visibleInExternalLayerSwitcher: z.boolean().optional(),
	/**
	 * Derived visibility: this layer is shown only while every listed layer
	 * is visible (AND).
	 */
	visibleWhenLayerIds: z.array(z.string().min(1)).optional(),
});

export const vectorFeatureSourceOptionsSchema = z.looseObject({
	featureSourceId: z.string().optional(),
	featureSourcesControllerName: z.string().optional(),
	featureSelectionsControllerName: z.string().optional(),
	keepFeaturesInViewOptions: optionsSchema.optional(),
	fitFeaturesInViewOptions: optionsSchema.optional(),
	clusterFeatures: z.boolean().optional(),
	clusterFeaturesOptions: optionsSchema.optional(),
});

export const vectorFeatureSourceStateSchema = z.looseObject({
	type: z.literal("VectorFeatureSource"),
	options: vectorFeatureSourceOptionsSchema,
});

export const osmSourceStateSchema = z.looseObject({
	type: z.literal("OsmSource"),
	options: z.looseObject({url: z.string().optional()}),
});

export const tileWmsSourceStateSchema = z.looseObject({
	type: z.literal("TileWMSSource"),
	options: z.looseObject({
		projection: z.string().optional(),
		url: z.string().optional(),
		params: optionsSchema.optional(),
	}),
});

export const vectorTileSourceStateSchema = z.looseObject({
	type: z.literal("VectorTileSource"),
	options: z
		.looseObject({
			timer: z.number().optional(),
			doRefresh: z.boolean().optional(),
		})
		.optional(),
});

/** Source types whose options are described above. */
export const knownSourceSchemas: Record<string, z.ZodType> = {
	VectorFeatureSource: vectorFeatureSourceStateSchema,
	OsmSource: osmSourceStateSchema,
	TileWMSSource: tileWmsSourceStateSchema,
	VectorTileSource: vectorTileSourceStateSchema,
};

/** Known ol-proxy source shapes plus a fallback for other source types. */
export const layerSourceStateSchema = z.union([
	vectorFeatureSourceStateSchema,
	osmSourceStateSchema,
	tileWmsSourceStateSchema,
	z.looseObject({
		type: z.string(),
		options: optionsSchema.optional(),
	}),
]);

export const layerOptionsSchema = z.looseObject({
	visible: z.boolean().optional(),
	selections: interactionsSelectionsSchema.optional(),
	source: layerSourceStateSchema.optional(),
});

export const descriptionSchema = z.looseObject({
	type: z.string(),
	options: layerOptionsSchema.optional(),
	metaData: layerMetaDataSchema.optional(),
});

/** A `MapboxVectorLayer` whose `options.source` is a string instead of a source description. */
function hasMapboxStyleSourceInSourceOption(layer: unknown): boolean {
	// Runs on values that already failed the object schema (see `when` below),
	// so nothing about the shape can be assumed.
	if (typeof layer !== "object" || layer === null) {
		return false;
	}
	const {type, options} = layer as {type?: unknown; options?: unknown};
	return (
		type === "MapboxVectorLayer" &&
		typeof options === "object" &&
		options !== null &&
		typeof (options as {source?: unknown}).source === "string"
	);
}

export const layerConfigSchema = descriptionSchema.refine(
	(layer) => !hasMapboxStyleSourceInSourceOption(layer),
	{
		path: ["options", "source"],
		error: '"options.source" is reserved for a source description ({type, options}). Name the style source of a MapboxVectorLayer with "options.sourceId" instead.',
		// Also run when the source union already failed, to supersede its generic message.
		when: () => true,
	},
);

export const mapConfigSchema = z
	.looseObject({
		layers: z.record(z.string(), layerConfigSchema).optional(),
		size: z.tuple([z.number(), z.number()]).optional(),
		view: optionsSchema.optional(),
		controls: optionsSchema.optional(),
		interactions: optionsSchema.optional(),
		visibleLayers: z.array(z.string()).optional(),
		viewportAnchor: optionsSchema.optional(),
	})
	.partial();

/** Loose-object schema output plus ol-proxy option bag. */
type LooseOptions<T extends z.ZodType> = z.infer<T> & Options;

export type LayerMetaData = z.infer<typeof layerMetaDataSchema>;
export type InteractionsSelections = z.infer<
	typeof interactionsSelectionsSchema
>;
export type VectorFeatureSourceOptions = LooseOptions<
	typeof vectorFeatureSourceOptionsSchema
>;
export type VectorFeatureSourceState = z.infer<
	typeof vectorFeatureSourceStateSchema
> & {
	options: VectorFeatureSourceOptions;
};
export type LayerSourceState = z.infer<typeof layerSourceStateSchema>;
export type LayerOptions = {
	visible?: boolean;
	selections?: InteractionsSelections;
	source?: LayerSourceState;
} & Omit<Options, "visible" | "selections" | "source">;

type WithLayerOptions<T extends {options?: unknown}> = Omit<T, "options"> & {
	options?: LayerOptions;
};

export type Description = WithLayerOptions<
	Omit<z.infer<typeof descriptionSchema>, "type" | "metaData">
> & {
	type: string;
	metaData?: LayerMetaData;
};
export type LayerConfig = Description;
export type MapConfig = Omit<z.infer<typeof mapConfigSchema>, "layers"> & {
	layers?: Record<string, LayerConfig>;
};
