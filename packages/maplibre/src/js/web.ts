import {
	Map as GLMap,
	type GeoJSONSource,
	type MapMouseEvent,
	type MapOptions,
} from "maplibre-gl";

import type {EnhancedStore} from "@mapsight/core/types";

import {
	type LayerGroup,
	type Scene,
	type SourceLayer,
	featureIdProperty,
} from "./layers";
import {type MapLibreOptions, bindMapLibre} from "./renderer";

export interface WebOptions extends MapLibreOptions {
	hitTolerance?: number;
	onError?: (error: Error) => void;
}

function sourceKey(group: LayerGroup) {
	const source = group.source;
	return JSON.stringify(
		source.type === "geojson" ? {...source, data: undefined} : source,
	);
}

function patchProperties(
	from: unknown,
	to: unknown,
	set: (key: string, value: unknown) => void,
) {
	const before = (from ?? {}) as Record<string, unknown>;
	const after = (to ?? {}) as Record<string, unknown>;
	for (const key of new Set([
		...Object.keys(before),
		...Object.keys(after),
	])) {
		if (JSON.stringify(before[key]) !== JSON.stringify(after[key]))
			set(key, after[key] ?? null);
	}
}

/** Update a layer in place. Re-adding a symbol layer resets its placement and
 * fades labels and icons on every hover. */
function patchLayer(map: GLMap, old: SourceLayer, next: SourceLayer) {
	const {
		paint: oldPaint,
		layout: oldLayout,
		filter: oldFilter,
		...oldStyle
	} = old;
	const {paint, layout, filter, ...style} = next;
	if (JSON.stringify(oldStyle) !== JSON.stringify(style)) return false;
	type Layout = Parameters<GLMap["setLayoutProperty"]>;
	type Paint = Parameters<GLMap["setPaintProperty"]>;
	if (JSON.stringify(oldFilter) !== JSON.stringify(filter))
		map.setFilter(next.id, filter ?? null);
	patchProperties(oldLayout, layout, (key, value) =>
		map.setLayoutProperty(next.id, key as Layout[1], value as Layout[2]),
	);
	patchProperties(oldPaint, paint, (key, value) =>
		map.setPaintProperty(next.id, key as Paint[1], value as Paint[2]),
	);
	return true;
}

/** Keep workers and their feature indexes alive across selection and data updates. */
function reconcile(
	map: GLMap,
	previous: Scene,
	next: Scene,
	fail: (error: Error) => void,
) {
	const before = new Map(previous.groups.map((group) => [group.id, group]));
	const after = new Map(next.groups.map((group) => [group.id, group]));
	const reordered = previous.groups.some(
		(group, index) =>
			group.id !== next.groups[index]?.id ||
			group.layers.some(
				(layer, i) => layer.id !== next.groups[index]?.layers[i]?.id,
			),
	);
	for (const old of previous.groups) {
		const group = after.get(old.id);
		if (old === group) continue;
		if (group && sourceKey(old) === sourceKey(group)) continue;
		for (const layer of old.layers)
			if (map.getLayer(layer.id)) map.removeLayer(layer.id);
		if (map.getSource(old.id)) map.removeSource(old.id);
		before.delete(old.id);
	}
	for (const group of next.groups) {
		const old = before.get(group.id);
		if (!old) {
			map.addSource(group.id, group.source);
		} else if (
			old.source.type === "geojson" &&
			group.source.type === "geojson" &&
			old.source.data !== group.source.data
		) {
			const source = map.getSource<GeoJSONSource>(group.id);
			void source?.setData(group.source.data).catch(fail);
		}
		if (old && old !== group) {
			for (const layer of old.layers) {
				if (
					!group.layers.some((item) => item.id === layer.id) &&
					map.getLayer(layer.id)
				)
					map.removeLayer(layer.id);
			}
		}
	}
	// Insert from the top down so newly visible groups keep their catalog position.
	let above: string | undefined;
	for (const group of [...next.groups].reverse()) {
		const old = before.get(group.id);
		for (const layer of [...group.layers].reverse()) {
			const existing = old?.layers.find((item) => item.id === layer.id);
			if (
				!existing ||
				(old !== group && !patchLayer(map, existing, layer))
			) {
				if (existing && map.getLayer(existing.id))
					map.removeLayer(existing.id);
				map.addLayer(layer, above);
			} else if (reordered) map.moveLayer(layer.id, above);
			above = layer.id;
		}
	}
}

/** Own a MapLibre GL JS map. The fallback style returns when no style layer is visible. */
export function createMapLibreMap(
	store: EnhancedStore,
	mapOptions: MapOptions,
	options: WebOptions = {},
) {
	const fallback = mapOptions.style ?? {
		version: 8 as const,
		sources: {},
		layers: [],
	};
	const map = new GLMap({...mapOptions, style: fallback});
	let scene: Scene = {groups: []};
	let rendered: Scene = {groups: []};
	let ready = false;
	let disposed = false;
	function fail(error: Error) {
		if (disposed) return;
		if (options.onError) options.onError(error);
		else console.error(error);
	}
	function draw() {
		if (!ready || disposed) return;
		reconcile(map, rendered, scene, fail);
		rendered = scene;
	}
	function loadStyle() {
		rendered = {groups: []};
		ready = true;
		draw();
	}
	map.on("style.load", loadStyle);
	map.on("error", (event) =>
		fail(
			event.error instanceof Error
				? event.error
				: new Error(event.error.message),
		),
	);
	function connect() {
		return bindMapLibre(
			store,
			{
				render(next) {
					const changeStyle = scene.styleUrl !== next.styleUrl;
					scene = next;
					if (changeStyle) {
						ready = false;
						map.setStyle(scene.styleUrl ?? fallback, {diff: false});
					} else draw();
				},
				constrain({minZoom, maxZoom, maxBounds}) {
					const min = minZoom ?? mapOptions.minZoom ?? null;
					const max = maxZoom ?? mapOptions.maxZoom ?? null;
					try {
						// MapLibre rejects a minimum above the current maximum, so
						// raise the maximum first when the zoom range moves up.
						if (min !== null && min > map.getMaxZoom()) {
							map.setMaxZoom(max);
							map.setMinZoom(min);
						} else {
							map.setMinZoom(min);
							map.setMaxZoom(max);
						}
						map.setMaxBounds(
							maxBounds ?? mapOptions.maxBounds ?? null,
						);
					} catch (error) {
						fail(
							error instanceof Error
								? error
								: new Error(String(error)),
						);
					}
				},
				move({duration, ...camera}) {
					if (duration) map.easeTo({...camera, duration});
					else map.jumpTo(camera);
				},
				resize() {
					map.resize();
				},
			},
			options,
		);
	}
	const binding = (() => {
		try {
			return connect();
		} catch (error) {
			map.remove();
			throw error;
		}
	})();

	function sample() {
		const {lng, lat} = map.getCenter();
		binding.reportCamera({
			center: [lng, lat],
			zoom: map.getZoom(),
			bearing: map.getBearing(),
		});
	}
	function size() {
		const container = map.getContainer();
		binding.reportSize([container.clientWidth, container.clientHeight]);
	}
	// Browsers also send mouse events after a tap, without a pointer type.
	let isTouch = false;
	function trackPointer(event: PointerEvent) {
		isTouch = event.pointerType === "touch";
	}
	const canvas = map.getCanvas();
	canvas.addEventListener("pointerdown", trackPointer, true);
	canvas.addEventListener("pointermove", trackPointer, true);
	function clearHover() {
		map.getCanvas().style.cursor = "";
		binding.hover();
	}
	const {editor} = options;
	function press(layerId: string, id: string) {
		return (
			(isTouch && binding.press(layerId, id)) ||
			// Layers without a touch setting use the mouse one.
			binding.press(layerId, id, false)
		);
	}
	function hit(event: MapMouseEvent, hover: boolean, begin = false) {
		if (!ready) return;
		const editing = editor?.getSnapshot().active;
		if (editing && hover) {
			clearHover();
			map.getCanvas().style.cursor = "crosshair";
			return;
		}
		const {x, y} = event.point;
		const tolerance = options.hitTolerance ?? 5;
		const groups = rendered.groups.filter((group) => group.interactive);
		const layers = groups.flatMap((group) =>
			group.layers.map((layer) => layer.id),
		);
		const hits = !layers.length
			? []
			: map.queryRenderedFeatures(
					[
						[x - tolerance, y - tolerance],
						[x + tolerance, y + tolerance],
					],
					{layers},
				);
		if (editing) {
			// Prefer handles over the preview and edited features beneath them,
			// and try the next hit when the editor rejects one. Clusters do not
			// intercept edit taps.
			const ordered = [
				...hits.filter((f) => typeof f.properties.handle === "number"),
				...hits.filter((f) => typeof f.properties.handle !== "number"),
			];
			const position = event.lngLat.toArray();
			for (const feature of ordered) {
				const group = groups.find((item) => item.id === feature.source);
				if (!group || feature.properties.cluster_id !== undefined)
					continue;
				if (binding.edit(position, group, feature.properties, begin))
					return true;
			}
			return !begin && binding.edit(position);
		}
		for (const feature of hits) {
			const group = groups.find((item) => item.id === feature.source);
			if (!group) continue;
			const cluster: unknown = feature.properties.cluster_id;
			if (
				typeof cluster === "number" &&
				feature.geometry.type === "Point" &&
				group.source.type === "geojson" &&
				group.source.cluster
			) {
				if (hover) {
					binding.hover();
					map.getCanvas().style.cursor = "pointer";
				} else {
					const [lon, lat] = feature.geometry.coordinates;
					const source = map.getSource<GeoJSONSource>(group.id);
					if (source && lon !== undefined && lat !== undefined)
						void binding
							.expand(
								group.layerId,
								[lon, lat],
								source.getClusterExpansionZoom(cluster),
							)
							.catch(fail);
				}
				return;
			}
			const id: unknown = feature.properties[featureIdProperty];
			if (typeof id !== "string") continue;
			if (
				hover
					? binding.hover(group.layerId, id)
					: press(group.layerId, id)
			) {
				if (hover) map.getCanvas().style.cursor = "pointer";
				return;
			}
		}
		if (hover) clearHover();
		else binding.release();
	}
	let pressed: MapMouseEvent | undefined;
	let skipClick = false;
	function abortDrag() {
		if (pressed && editor?.getSnapshot().placing) editor.cancel();
		pressed = undefined;
	}
	function key(event: KeyboardEvent) {
		if (!editor?.getSnapshot().active) return;
		const name = event.key.toLowerCase();
		if (name === "escape") editor.cancel();
		else if (name === "enter") editor.finish();
		else if (name === "delete" || name === "backspace") editor.remove();
		else if (event.ctrlKey || event.metaKey) {
			if (name === "y" || (name === "z" && event.shiftKey)) editor.redo();
			else if (name === "z") editor.undo();
			else return;
		} else return;
		pressed = undefined;
		event.preventDefault();
		event.stopPropagation();
	}
	if (editor) {
		map.getCanvas().addEventListener("keydown", key, true);
		map.on("mousedown", (event) => {
			skipClick = false;
			if (
				!editor.getSnapshot().active ||
				event.originalEvent.button !== 0
			)
				return;
			map.getCanvas().focus({preventScroll: true});
			if (hit(event, false, true)) {
				// The press already selected; skip its click. Only a drag that
				// moves geometry stops MapLibre from panning the map.
				skipClick = true;
				if (editor.getSnapshot().placing) {
					event.preventDefault();
					pressed = event;
				}
			}
		});
		map.on("mouseup", (event) => {
			if (
				pressed &&
				event.point.dist(pressed.point) >= 3 &&
				editor.getSnapshot().placing
			)
				editor.tap(event.lngLat.toArray());
			pressed = undefined;
		});
		map.on("dblclick", (event) => {
			if (!editor.getSnapshot().active) return;
			event.preventDefault();
			editor.finish();
		});
	}
	map.on("click", (event) => {
		if (
			!skipClick &&
			!(editor?.getSnapshot().active && event.originalEvent.detail > 1)
		)
			hit(event, false);
		skipClick = false;
	});
	map.on("mousemove", (event) => {
		if (pressed) {
			if (event.point.dist(pressed.point) >= 3)
				editor?.move(event.lngLat.toArray());
		} else if (!isTouch) hit(event, true);
	});
	map.on("mouseout", () => {
		abortDrag();
		clearHover();
	});
	map.on("moveend", sample);
	map.on("resize", size);
	map.on("remove", () => {
		disposed = true;
		canvas.removeEventListener("keydown", key, true);
		canvas.removeEventListener("pointerdown", trackPointer, true);
		canvas.removeEventListener("pointermove", trackPointer, true);
		binding.dispose();
		abortDrag();
	});
	size();
	sample();
	return map;
}
