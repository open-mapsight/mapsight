import {getFilteredFeatures} from "@mapsight/core/lib/feature-selections/selectors";
import type {MapCommand} from "@mapsight/core/lib/map/headless-controller";
import {
	type Options,
	isVectorFeatureSource,
} from "@mapsight/core/lib/map/state";
import type {Feature} from "@mapsight/core/types";

import {
	DEFAULT_MAP_ANIMATION_DURATION,
	resolveFeatureFitOptions,
} from "./config/map/navigation";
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
	let known: Set<string> | undefined;
	for (const name of Array.isArray(names) ? names : defaults) {
		if (typeof name !== "string") continue;
		const selection = layer.selections?.[name];
		if (!selection) continue;
		const selectedIds = getFilteredFeatures(selection) ?? [];
		if (previous && selection === previous.selections?.[name]) {
			// A refresh keeps the camera. Like OpenLayers, only navigate to
			// selected features that were not in the source before, e.g. on load.
			if (layer.features === previous.features) continue;
			known ??= new Set(
				previous.features?.map((feature) => String(feature.id)),
			);
			for (const id of selectedIds) if (!known.has(id)) ids.add(id);
			continue;
		}
		for (const id of selectedIds) ids.add(id);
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
	return {
		type: "fit",
		bounds,
		options: resolveFeatureFitOptions(options, keep),
	};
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
			: DEFAULT_MAP_ANIMATION_DURATION;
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
