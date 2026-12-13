import {
	DEFAULT_MAP_ANIMATION_DURATION,
	resolveFeatureFitOptions,
} from "@mapsight/ui-headless/config/map/navigation";
import {mapExtentFromFeatures} from "@mapsight/ui-headless/helpers/geo";
import {
	type RenderLayer,
	bindMapRenderer,
} from "@mapsight/ui-headless/map-renderer";

import {getFilteredFeatures} from "@mapsight/core/lib/feature-selections/selectors";
import {
	type MapState,
	isVectorFeatureSource,
} from "@mapsight/core/lib/map/state";
import {viewStateSelector} from "@mapsight/core/lib/map/state-selectors";
import type {EnhancedStore} from "@mapsight/core/types";

import {
	type Camera,
	type Constraints,
	type FitOptions,
	type Position,
	fitCamera,
	fromCamera,
	toCamera,
	toConstraints,
} from "./camera";
import {type LayerOptions, type Scene, createSceneBuilder} from "./layers";

export interface MapLibreOptions extends LayerOptions {
	mapName?: string;
	reducedMotion?: boolean;
	/** Defaults to true. A source may override fitFeaturesInViewSelections. */
	fitSelection?: boolean;
}
export interface MapLibreTarget {
	render(scene: Scene): void;
	move(camera: Camera): void;
	constrain(limits: Constraints): void;
	resize(): void;
}

type Fit = {bounds: number[]; options: FitOptions};
function automaticFit(
	layer: RenderLayer,
	previous: RenderLayer | undefined,
	allowSelection: boolean,
): Fit | undefined {
	const source = layer.definition.options?.source;
	if (!layer.features?.length || !isVectorFeatureSource(source)) return;
	const opts = source.options;
	const all = opts.fitAllFeaturesInView;
	let features = layer.features;
	if (all === true || all === "once") {
		if (
			previous?.features === features ||
			(all === "once" && previous?.features?.length)
		)
			return;
	} else {
		if (!allowSelection) return;
		const selections = Array.isArray(opts.fitFeaturesInViewSelections)
			? opts.fitFeaturesInViewSelections
			: ["select"];
		const ids = new Set<string>();
		for (const name of selections) {
			if (typeof name !== "string") continue;
			const current = layer.selections?.[name];
			if (
				current === previous?.selections?.[name] &&
				previous?.features?.length
			)
				continue;
			for (const id of getFilteredFeatures(current) ?? []) ids.add(id);
		}
		if (!ids.size) return;
		features = features.filter((feature) => ids.has(String(feature.id)));
	}
	const bounds = mapExtentFromFeatures(features);
	if (!bounds) return;
	return {
		bounds,
		options: resolveFeatureFitOptions(opts.fitFeaturesInViewOptions),
	};
}

/** Shared bidirectional binding for GL JS and MapLibre Native. */
export function bindMapLibre(
	store: EnhancedStore,
	target: MapLibreTarget,
	options: MapLibreOptions = {},
) {
	const build = createSceneBuilder(options);
	const name = options.mapName ?? "map";
	const state = () => store.getState()[name] as MapState;
	let previous = new Map<string, RenderLayer>();
	let pending: Fit | undefined;
	let disposed = false;
	let hovered: string | undefined;
	let pressed: {layerId: string; id: string; touch: boolean} | undefined;
	let size: Position | undefined;
	function move(camera: Camera) {
		pending = undefined;
		if (!disposed)
			target.move(
				options.reducedMotion ? {...camera, duration: 0} : camera,
			);
	}
	function fit(request: Fit) {
		if (!size || !size[0] || !size[1]) {
			pending = request;
			return;
		}
		pending = undefined;
		const camera = fitCamera(
			request.bounds,
			request.options,
			viewStateSelector(state()) ?? {},
			size,
		);
		if (camera) move(camera);
	}
	const binding = bindMapRenderer(
		store,
		{
			render(layers) {
				let request: Fit | undefined;
				for (const layer of layers) {
					const old = previous.get(layer.id);
					if (layer !== old)
						request ??= automaticFit(
							layer,
							old,
							options.fitSelection !== false,
						);
				}
				previous = new Map(layers.map((layer) => [layer.id, layer]));
				target.render(build(layers));
				if (request) fit(request);
			},
			view(view, old) {
				if (
					!old ||
					view.minZoom !== old.minZoom ||
					view.maxZoom !== old.maxZoom ||
					view.extent !== old.extent ||
					view.maxResolution !== old.maxResolution ||
					view.minResolution !== old.minResolution
				)
					target.constrain(toConstraints(view));
				const camera = toCamera(view, old);
				if (Object.keys(camera).length) move({...camera, duration: 0});
			},
			command(command) {
				if (command.type === "resize") target.resize();
				else if (command.type === "fit") fit(command);
				else
					move({
						...toCamera(command.options),
						duration:
							command.options.duration ??
							DEFAULT_MAP_ANIMATION_DURATION,
					});
			},
		},
		name,
	);

	return {
		dispose() {
			disposed = true;
			pending = undefined;
			previous.clear();
			binding.dispose();
		},
		reportCamera(sample: Required<Omit<Camera, "duration">>) {
			binding.reportView(fromCamera(sample));
		},
		reportSize(next: Position) {
			if (disposed) return;
			size = next;
			binding.reportSize(next);
			if (pending) fit(pending);
		},
		press(layerId: string, id: string, touch = true) {
			const handled = binding.interact(
				layerId,
				touch ? "touch" : "mousedown",
				id,
			);
			if (handled) pressed = {layerId, id, touch};
			return handled;
		},
		/** A press that hits no feature releases the feature the map last
		 * selected, as OpenLayers does. Selections made elsewhere remain. */
		release() {
			const last = pressed;
			pressed = undefined;
			if (!last || disposed) return;
			const interaction = last.touch ? "touch" : "mousedown";
			const layer = previous.get(last.layerId);
			const name = layer?.definition.options?.selections?.[interaction];
			const ids = name ? layer?.selections?.[name]?.features : undefined;
			if (ids?.length === 1 && ids[0] === last.id)
				binding.interact(last.layerId, interaction);
		},
		hover(layerId?: string, id?: string) {
			if (hovered && hovered !== layerId)
				binding.interact(hovered, "mouseover");
			hovered = layerId;
			return (
				layerId !== undefined &&
				binding.interact(layerId, "mouseover", id)
			);
		},
		async expand(layerId: string, center: Position, zoom: Promise<number>) {
			const features = previous.get(layerId)?.features;
			const level = await zoom;
			if (features && previous.get(layerId)?.features === features)
				move({
					center,
					zoom: level,
					duration: DEFAULT_MAP_ANIMATION_DURATION,
				});
		},
	};
}
export type MapLibreBinding = ReturnType<typeof bindMapLibre>;
