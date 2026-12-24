import {DEFAULT_MAP_ANIMATION_DURATION} from "@mapsight/ui-headless/config/map/navigation";
import {createFeatureNavigation} from "@mapsight/ui-headless/feature-navigation";
import {
	type RenderLayer,
	bindMapRenderer,
} from "@mapsight/ui-headless/map-renderer";

import type {MapCommand} from "@mapsight/core/lib/map/headless-controller";
import type {MapState} from "@mapsight/core/lib/map/state";
import {viewStateSelector} from "@mapsight/core/lib/map/state-selectors";
import type {EnhancedStore} from "@mapsight/core/types";

import {
	type Camera,
	type Constraints,
	type Position,
	fitCamera,
	fromCamera,
	toCamera,
	toConstraints,
	viewFromCamera,
} from "./camera";
import {type EditorLayerOptions, editingScene, editorHit} from "./editing";
import {fitViewport} from "./fit-viewport";
import {
	type LayerGroup,
	type LayerOptions,
	type Scene,
	createSceneBuilder,
} from "./layers";
import {type StyleView, sameStyleView} from "./styles";

export interface MapLibreOptions extends LayerOptions, EditorLayerOptions {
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

type Fit = Extract<MapCommand, {type: "fit"}>;

/** Shared bidirectional binding for GL JS and MapLibre Native. */
export function bindMapLibre(
	store: EnhancedStore,
	target: MapLibreTarget,
	options: MapLibreOptions = {},
) {
	const build = createSceneBuilder(options);
	const navigation = createFeatureNavigation(options.fitSelection);
	const {editor} = options;
	const name = options.mapName ?? editor?.mapName ?? "map";
	if (editor && editor.mapName !== name)
		throw new TypeError("Editor and renderer must target the same map");
	const state = () => store.getState()[name] as MapState;
	function readStyleView(): StyleView {
		const map = state();
		const view = viewStateSelector(map);
		return {
			zoom: view?.zoom ?? 0,
			resolution: view?.resolution,
			rotation: view?.rotation,
			size: map.size,
		};
	}
	let styleView = readStyleView();
	let previous = new Map<string, RenderLayer>();
	let pending: {fit: Fit; layer?: RenderLayer} | undefined;
	let disposed = false;
	let scene: Scene = {groups: []};
	function render(layers: readonly RenderLayer[]) {
		scene = build(layers, styleView);
		target.render(editingScene(scene, options));
	}
	function editing(layer: RenderLayer) {
		return editor?.layerId === layer.id && editor.getSnapshot().active;
	}
	let hovered: string | undefined;
	let pressed: {layerId: string; id: string; touch: boolean} | undefined;
	let size: Position | undefined;
	let ready = false;
	function move(camera: Camera, syncView = true) {
		pending = undefined;
		if (disposed) return;
		if (syncView && ready) {
			const next = viewFromCamera(
				camera,
				toConstraints(viewStateSelector(state()) ?? {}),
			);
			if (Object.keys(next).length) binding.reportView(next);
		}
		target.move(options.reducedMotion ? {...camera, duration: 0} : camera);
	}
	function fit(request: Fit, layer?: RenderLayer) {
		// During expansion the map can have a size but no room inside the padding.
		if (
			!size ||
			!size[0] ||
			!size[1] ||
			!fitViewport(size, request.options.padding)
		) {
			pending = {fit: request, layer};
			return;
		}
		pending = undefined;
		applyFit(request, size);
	}
	function applyFit(request: Fit, viewportSize: Position) {
		const camera = fitCamera(
			request.bounds,
			request.options,
			viewStateSelector(state()) ?? {},
			viewportSize,
		);
		if (camera) move(camera);
	}
	const binding = bindMapRenderer(
		store,
		{
			render(layers) {
				const old = previous;
				previous = new Map(layers.map((layer) => [layer.id, layer]));
				styleView = readStyleView();
				render(layers);
				if (pending?.layer && !previous.has(pending.layer.id))
					pending = undefined;
				for (const layer of layers) {
					if (editing(layer)) continue;
					const request = navigation.changed(
						layer,
						old.get(layer.id),
					);
					if (!request) continue;
					if (request.type === "fit") fit(request, layer);
					else
						move({
							...toCamera(request.options),
							duration: request.options.duration,
						});
					break;
				}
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
				if (Object.keys(camera).length)
					move({...camera, duration: 0}, false);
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
	ready = true;

	const stopEditing = editor?.subscribe(() => {
		if (!disposed) target.render(editingScene(scene, options));
	});
	const stopStyleView =
		options.vectorStyle &&
		store.subscribe(() => {
			const next = readStyleView();
			if (disposed || sameStyleView(styleView, next)) return;
			styleView = next;
			render([...previous.values()]);
		});
	return {
		dispose() {
			stopEditing?.();
			stopStyleView?.();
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
			// A collapsed container's first real layout is not a resize.
			const resized = Boolean(
				size?.[0] &&
				size[1] &&
				(size[0] !== next[0] || size[1] !== next[1]),
			);
			size = next;
			binding.reportSize(next);
			if (!next[0] || !next[1]) return;
			if (pending) {
				const deferred = pending;
				pending = undefined;
				const layer = deferred.layer && previous.get(deferred.layer.id);
				if (layer && editing(layer)) return;
				if (layer === deferred.layer) fit(deferred.fit, layer);
				else if (layer) {
					// Recheck a selection or source that changed before first layout.
					const current = createFeatureNavigation(
						options.fitSelection,
					).changed(layer);
					if (current?.type === "fit") fit(current, layer);
				}
			} else if (resized) {
				for (const layer of previous.values()) {
					if (editing(layer)) continue;
					const request = navigation.resized(layer);
					if (request) {
						// Resize fits are recalculated on the next resize.
						applyFit(request, next);
						break;
					}
				}
			}
		},
		edit(
			position: Position,
			group?: LayerGroup,
			properties?: Record<string, unknown> | null,
			begin = false,
		) {
			if (
				!editor?.getSnapshot().active ||
				(group && group.layerId !== editor.layerId)
			)
				return false;
			const hit = editorHit(group, properties);
			if (begin) return editor.begin(position, hit);
			editor.tap(position, hit);
			return true;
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
