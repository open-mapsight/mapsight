import type Feature from "ol/Feature.js";
import OlMap from "ol/Map.js";
import {unByKey} from "ol/Observable.js";
import View from "ol/View.js";
import GeoJSON from "ol/format/GeoJSON.js";
import {WORKER_OFFSCREEN_CANVAS} from "ol/has.js";
import TileLayer from "ol/layer/Tile.js";
import VectorLayer from "ol/layer/Vector.js";
import {get as getProjection, transform} from "ol/proj.js";
import CompositeMapRenderer from "ol/renderer/Composite.js";
import VectorSource from "ol/source/Vector.js";
import XYZ from "ol/source/XYZ.js";

import {OffscreenCanvas} from "./install-ol-node-env.ts";
import {createXyzTileLoadFunction} from "./tile-load.ts";
import {
	type CreateMapBitmapRendererOptions,
	DEFAULT_USER_AGENT,
	type GeoJsonFeatureCollection,
	type MapBitmap,
	type MapBitmapRenderer,
	type VectorFeatures,
	type ViewSpec,
} from "./types.ts";
import {scaledBitmapDimensions} from "./worker-protocol.ts";

const DEFAULT_TIMEOUT_MS = 20_000;
const VIEW_PROJECTION = "EPSG:3857";

function assertSize(width: number, height: number): void {
	if (
		!Number.isInteger(width) ||
		!Number.isInteger(height) ||
		width <= 0 ||
		height <= 0
	) {
		throw new Error(
			`@mapsight/ol-bitmap: width and height must be positive integers (got ${width}×${height})`,
		);
	}
}

function resolveCenter(
	center: [number, number],
	projection = "EPSG:4326",
): [number, number] {
	const known = getProjection(projection.replace(/^epsg:/iu, "EPSG:"));
	if (!known) {
		throw new Error(
			`@mapsight/ol-bitmap: unknown view.projection "${projection}". Define it with proj4 and pass proj4 to register() from "ol/proj/proj4".`,
		);
	}
	const [x, y] = transform(center, known, VIEW_PROJECTION);
	if (!Number.isFinite(x) || !Number.isFinite(y)) {
		throw new Error(
			`@mapsight/ol-bitmap: view.center [${center.join(", ")}] is not a valid ${projection} coordinate`,
		);
	}
	return [x!, y!];
}

function applyView(
	olView: View,
	spec: Partial<ViewSpec>,
	defaultProjection: string | undefined,
): void {
	if (spec.center) {
		olView.setCenter(
			resolveCenter(spec.center, spec.projection ?? defaultProjection),
		);
	}
	if (spec.zoom !== undefined) {
		olView.setZoom(spec.zoom);
	}
	if (spec.resolution !== undefined) {
		olView.setResolution(spec.resolution);
	}
}

function isFeatureCollection(
	features: VectorFeatures,
): features is GeoJsonFeatureCollection {
	return (
		!Array.isArray(features) &&
		features !== null &&
		typeof features === "object" &&
		features.type === "FeatureCollection"
	);
}

function readFeatures(features: VectorFeatures): Feature[] {
	if (isFeatureCollection(features)) {
		return new GeoJSON().readFeatures(features, {
			dataProjection: "EPSG:4326",
			featureProjection: VIEW_PROJECTION,
		});
	}
	return features;
}

function waitForRender(
	map: OlMap,
	timeoutMs: number,
	signal: AbortSignal,
): Promise<void> {
	return new Promise((resolve, reject) => {
		const onAbort = () => {
			cleanup();
			reject(
				signal.reason instanceof Error
					? signal.reason
					: new Error("@mapsight/ol-bitmap: render aborted"),
			);
		};
		const timeout = setTimeout(() => {
			cleanup();
			reject(
				new Error(
					`@mapsight/ol-bitmap: rendercomplete timed out after ${timeoutMs}ms`,
				),
			);
		}, timeoutMs);
		const key = map.once("rendercomplete", () => {
			cleanup();
			resolve();
		});
		function cleanup(): void {
			clearTimeout(timeout);
			signal.removeEventListener("abort", onAbort);
			unByKey(key);
		}
		if (signal.aborted) {
			onAbort();
			return;
		}
		signal.addEventListener("abort", onAbort, {once: true});
		map.render();
	});
}

export function createMapBitmapRenderer(
	options: CreateMapBitmapRendererOptions,
): Promise<MapBitmapRenderer> {
	try {
		return Promise.resolve(createMapBitmapRendererSync(options));
	} catch (error) {
		return Promise.reject(
			error instanceof Error ? error : new Error(String(error)),
		);
	}
}

function createMapBitmapRendererSync(
	options: CreateMapBitmapRendererOptions,
): MapBitmapRenderer {
	if (!WORKER_OFFSCREEN_CANVAS) {
		throw new Error(
			"@mapsight/ol-bitmap must be imported before `ol` in this process so the worker/OffscreenCanvas path is active.",
		);
	}

	assertSize(options.width, options.height);
	if (!options.view.center) {
		throw new Error("@mapsight/ol-bitmap: view.center is required");
	}
	if (
		options.view.zoom === undefined &&
		options.view.resolution === undefined
	) {
		throw new Error(
			"@mapsight/ol-bitmap: view.zoom or view.resolution is required",
		);
	}

	const pixelRatio = options.pixelRatio ?? 1;
	if (
		typeof pixelRatio !== "number" ||
		!Number.isFinite(pixelRatio) ||
		pixelRatio <= 0
	) {
		throw new Error(
			`@mapsight/ol-bitmap: pixelRatio must be a positive finite number (got ${String(pixelRatio)})`,
		);
	}

	const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
	const userAgent = options.userAgent ?? DEFAULT_USER_AGENT;
	const failOnTileError = options.failOnTileError ?? false;
	const defaultProjection = options.view.projection;
	const {width: canvasWidth, height: canvasHeight} = scaledBitmapDimensions(
		options.width,
		options.height,
		pixelRatio,
	);
	const canvas = new OffscreenCanvas(canvasWidth, canvasHeight);
	const scaleX = canvasWidth / options.width;
	const scaleY = canvasHeight / options.height;
	if (pixelRatio !== 1) {
		// OlMap.updateSize() divides canvas dimensions by the context scale to
		// recover the CSS viewport size.
		canvas.getContext("2d").scale(scaleX, scaleY);
	}
	const vectorSources = new Map<string, VectorSource>();
	let unnamedVectorCount = 0;
	const xyzSources: XYZ[] = [];
	let totalTilesLoaded = 0;
	const tileErrors: string[] = [];
	// OpenLayers keeps failed tiles in its cache in the ERROR state and never
	// reloads them, so refresh the tile sources before the next render.
	let tileFailedSinceRefresh = false;
	// Tile loads still decoding when a frame ends must report into that frame,
	// not the next one, so each frame waits for its loads to settle.
	let pendingTileLoads = 0;
	const tileIdleWaiters = new Set<() => void>();
	function tileLoadSettled(): void {
		pendingTileLoads -= 1;
		if (pendingTileLoads === 0) {
			for (const waiter of tileIdleWaiters) {
				waiter();
			}
		}
	}
	function waitForTileLoadsToSettle(maxMs: number): Promise<void> {
		if (pendingTileLoads === 0) {
			return Promise.resolve();
		}
		return new Promise((resolve) => {
			const done = () => {
				clearTimeout(timer);
				tileIdleWaiters.delete(done);
				resolve();
			};
			const timer = setTimeout(done, maxMs);
			tileIdleWaiters.add(done);
		});
	}
	let activeTileAbort: AbortController | null = null;
	let activeTileSignal: AbortSignal | undefined;
	// OpenLayers also loads tiles outside a frame: once the map gets its
	// target, and when a late tile triggers another pass. Those loads still
	// end on dispose() and after the render timeout.
	const lifetimeAbort = new AbortController();
	function tileSignal(): AbortSignal {
		return (
			activeTileSignal ??
			AbortSignal.any([
				lifetimeAbort.signal,
				AbortSignal.timeout(Math.max(100, Math.round(timeoutMs))),
			])
		);
	}

	const layers = options.layers.map((spec) => {
		if (spec.type === "layer") {
			return spec.layer;
		}
		if (spec.type === "xyz") {
			const source = new XYZ({
				url: spec.url,
				attributions: spec.attributions,
				crossOrigin: spec.crossOrigin ?? "anonymous",
				maxZoom: spec.maxZoom,
				transition: 0,
				tileLoadFunction: createXyzTileLoadFunction(userAgent, {
					getSignal: tileSignal,
					onTileStart: () => {
						pendingTileLoads += 1;
					},
					onTileLoad: () => {
						totalTilesLoaded += 1;
						tileLoadSettled();
					},
					onTileError: (error) => {
						tileFailedSinceRefresh = true;
						tileErrors.push(error.message);
						tileLoadSettled();
					},
				}),
			});
			xyzSources.push(source);
			return new TileLayer({source});
		}
		const key =
			spec.key ??
			(unnamedVectorCount === 0
				? "vector"
				: `vector-${unnamedVectorCount}`);
		unnamedVectorCount += 1;
		const source = new VectorSource({
			features: spec.features ? readFeatures(spec.features) : [],
		});
		vectorSources.set(key, source);
		return new VectorLayer({
			source,
			style: spec.style,
			declutter: spec.declutter,
		});
	});

	const map = new OlMap({
		target: canvas as unknown as HTMLCanvasElement,
		controls: [],
		interactions: [],
		layers,
		pixelRatio,
		view: new View({
			center: resolveCenter(options.view.center, defaultProjection),
			projection: VIEW_PROJECTION,
			zoom: options.view.zoom,
			resolution: options.view.resolution,
		}),
	});

	if (pixelRatio !== 1) {
		const mapRenderer = map.getRenderer();
		if (mapRenderer instanceof CompositeMapRenderer) {
			// CompositeMapRenderer resets the target canvas transform to
			// identity before compositing offscreen layer canvases with their
			// CSS-space `canvas.style.transform`. Scope the CSS-to-physical
			// scale strictly to that compositing pass (between `declutter` and
			// `POSTCOMPOSE`) so direct-draw listeners such as layer
			// `postrender` handlers are never double-scaled.
			const ctx = canvas.getContext("2d");
			let compositingOffscreenLayers = false;
			const rawTransform = ctx.transform.bind(ctx);
			ctx.transform = (a, b, c, d, e, f) => {
				if (compositingOffscreenLayers) {
					ctx.scale(scaleX, scaleY);
				}
				rawTransform(a, b, c, d, e, f);
			};
			const rawRenderFrame = mapRenderer.renderFrame.bind(mapRenderer);
			const rawDeclutter = mapRenderer.declutter.bind(mapRenderer);
			const rawDispatchRenderEvent =
				mapRenderer.dispatchRenderEvent.bind(mapRenderer);
			mapRenderer.renderFrame = (frameState) => {
				compositingOffscreenLayers = false;
				try {
					rawRenderFrame(frameState);
				} finally {
					compositingOffscreenLayers = false;
				}
			};
			mapRenderer.declutter = (frameState, layerStates) => {
				rawDeclutter(frameState, layerStates);
				compositingOffscreenLayers = true;
			};
			mapRenderer.dispatchRenderEvent = (type, frameState) => {
				compositingOffscreenLayers = false;
				rawDispatchRenderEvent(type, frameState);
			};
		}
	}

	// OpenLayers draws in an animation frame. An error there, such as one from a
	// style function, would end the Node process, so make `render()` reject.
	const drawingRenderer = map.getRenderer();
	if (drawingRenderer) {
		const drawFrame = drawingRenderer.renderFrame.bind(drawingRenderer);
		drawingRenderer.renderFrame = (frameState) => {
			try {
				drawFrame(frameState);
			} catch (error) {
				activeTileAbort?.abort(
					error instanceof Error ? error : new Error(String(error)),
				);
			}
		};
	}

	let disposed = false;
	// Renders share one map and one canvas, so run them one at a time.
	let renderChain: Promise<unknown> = Promise.resolve();

	function assertOpen(): void {
		if (disposed) {
			throw new Error("@mapsight/ol-bitmap: renderer has been disposed");
		}
	}

	async function renderFrame(
		view: Partial<ViewSpec> | undefined,
	): Promise<MapBitmap> {
		assertOpen();
		if (view) {
			applyView(map.getView(), view, defaultProjection);
		}
		if (tileFailedSinceRefresh) {
			tileFailedSinceRefresh = false;
			totalTilesLoaded = 0;
			for (const source of xyzSources) {
				source.refresh();
			}
		}
		tileErrors.length = 0;
		const tileAbort = new AbortController();
		activeTileAbort = tileAbort;
		activeTileSignal = AbortSignal.any([
			tileAbort.signal,
			AbortSignal.timeout(Math.max(100, Math.round(timeoutMs))),
		]);
		const started = performance.now();
		try {
			await waitForRender(map, timeoutMs, tileAbort.signal);
		} finally {
			tileAbort.abort();
			if (activeTileAbort === tileAbort) {
				activeTileAbort = null;
				activeTileSignal = undefined;
			}
			await waitForTileLoadsToSettle(1000);
		}
		if (
			failOnTileError &&
			(tileErrors.length > 0 ||
				(xyzSources.length > 0 && totalTilesLoaded === 0))
		) {
			const detail = tileErrors[0] ? `: ${tileErrors[0]}` : "";
			throw new Error(
				`@mapsight/ol-bitmap: tile load failed (${tileErrors.length} error(s), ${totalTilesLoaded} loaded${detail})`,
			);
		}
		let encodeTarget: OffscreenCanvas = canvas;
		if (options.background) {
			const composed = new OffscreenCanvas(canvas.width, canvas.height);
			const ctx = composed.getContext("2d");
			ctx.fillStyle = options.background;
			ctx.fillRect(0, 0, canvas.width, canvas.height);
			ctx.drawImage(canvas, 0, 0);
			encodeTarget = composed;
		}
		const buffer = Buffer.from(await encodeTarget.encode("png"));
		assertOpen();
		return {
			buffer,
			elapsedMs: performance.now() - started,
			height: canvas.height,
			mimeType: "image/png",
			width: canvas.width,
		} satisfies MapBitmap;
	}

	return {
		render(view) {
			const run = renderChain.then(() => renderFrame(view));
			renderChain = run.catch(() => {});
			return run;
		},
		setVectorFeatures(features, key = "vector") {
			assertOpen();
			const source = vectorSources.get(key);
			if (!source) {
				throw new Error(
					`@mapsight/ol-bitmap: no vector layer with key "${key}"`,
				);
			}
			source.clear();
			source.addFeatures(readFeatures(features));
		},
		dispose() {
			if (disposed) {
				return;
			}
			disposed = true;
			const reason = new Error(
				"@mapsight/ol-bitmap: renderer has been disposed",
			);
			activeTileAbort?.abort(reason);
			lifetimeAbort.abort(reason);
			activeTileAbort = null;
			activeTileSignal = undefined;
			map.setTarget(undefined);
			map.dispose();
		},
	};
}
