import {getFilteredFeatures} from "@mapsight/core/lib/feature-selections/selectors";
import type {
	MapCommand,
	MapFitOptions,
} from "@mapsight/core/lib/map/headless-controller";
import {
	type Options,
	isVectorFeatureSource,
} from "@mapsight/core/lib/map/state";
import type {Feature} from "@mapsight/core/types";

import {mapExtentFromFeatures} from "./helpers/geo";
import type {RenderLayer} from "./map-renderer";

type Navigation = Extract<MapCommand, {type: "animate" | "fit"}>;
type Fit = Extract<Navigation, {type: "fit"}>;

function selected(
	layer: RenderLayer,
	previous: RenderLayer | undefined,
	names: unknown,
	defaults: string[],
): readonly Feature[] {
	const ids = new Set<string>();
	for (const name of Array.isArray(names) ? names : defaults) {
		if (typeof name !== "string") continue;
		const selection = layer.selections?.[name];
		if (!selection) continue;
		if (
			previous &&
			selection === previous.selections?.[name] &&
			layer.features === previous.features
		)
			continue;
		for (const id of getFilteredFeatures(selection) ?? []) ids.add(id);
	}
	if (!ids.size) return [];
	return (
		layer.features?.filter((feature) => ids.has(String(feature.id))) ?? []
	);
}

function fit(
	features: readonly Feature[],
	options?: Options,
	keep = false,
): Fit | undefined {
	const bounds = mapExtentFromFeatures(features);
	if (!bounds) return;
	const padding = options?.padding;
	const settings: MapFitOptions = {
		duration:
			typeof options?.duration === "number" ? options.duration : 300,
		maxZoom: typeof options?.maxZoom === "number" ? options.maxZoom : 17,
		minResolution:
			typeof options?.minResolution === "number"
				? options.minResolution
				: undefined,
		keepZoom:
			typeof options?.keepZoom === "boolean" ? options.keepZoom : keep,
		skipIfInView: options?.skipIfInView !== false,
		padding:
			Array.isArray(padding) &&
			padding.length === 4 &&
			padding.every(Number.isFinite)
				? (padding as number[])
				: [32, 32, 32, 32],
	};
	return {type: "fit", bounds, options: settings};
}

function center(
	features: readonly Feature[],
	options: unknown,
): Navigation | undefined {
	const bounds = mapExtentFromFeatures(features);
	if (!bounds) return;
	const [x1, y1, x2, y2] = bounds;
	const duration =
		options &&
		typeof options === "object" &&
		"duration" in options &&
		typeof options.duration === "number"
			? options.duration
			: 300;
	return {
		type: "animate",
		options: {center: [(x1 + x2) / 2, (y1 + y2) / 2], duration},
	};
}

/** Derive map commands from vector source options. Create one instance per map. */
export function createFeatureNavigation(allowSelection = true) {
	const once = new WeakSet<object>();
	return {
		changed(
			layer: RenderLayer,
			previous?: RenderLayer,
		): Navigation | undefined {
			const source = layer.definition.options?.source;
			if (
				!layer.features?.length ||
				layer === previous ||
				!isVectorFeatureSource(source)
			)
				return;
			const opts = source.options;
			const fitAll = opts.fitAllFeaturesInView;
			const centerAll = opts.centerAllFeaturesInView;
			const all = fitAll || centerAll;
			if (all === true || all === "once") {
				if (
					layer.features === previous?.features ||
					(all === "once" && once.has(source))
				)
					return;
				const command = fitAll
					? fit(layer.features, opts.fitFeaturesInViewOptions)
					: center(layer.features, opts.centerFeaturesInViewOptions);
				if (command && all === "once") once.add(source);
				return command;
			}
			if (!allowSelection) return;
			return (
				fit(
					selected(
						layer,
						previous,
						opts.fitFeaturesInViewSelections,
						["select"],
					),
					opts.fitFeaturesInViewOptions,
				) ??
				center(
					selected(
						layer,
						previous,
						opts.centerFeaturesInViewSelections,
						[],
					),
					opts.centerFeaturesInViewOptions,
				)
			);
		},
		resized(layer: RenderLayer): Fit | undefined {
			const source = layer.definition.options?.source;
			if (!layer.features?.length || !isVectorFeatureSource(source))
				return;
			const opts = source.options;
			if (opts.keepAllFeaturesInView !== true && !allowSelection) return;
			return fit(
				opts.keepAllFeaturesInView === true
					? layer.features
					: selected(
							layer,
							undefined,
							opts.keepFeaturesInViewSelections,
							["select"],
						),
				opts.keepFeaturesInViewOptions,
				true,
			);
		},
	};
}
