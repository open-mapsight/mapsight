import type Tile from "ol/Tile";
import TileState from "ol/TileState";
import type VectorRenderTile from "ol/VectorRenderTile";
import VectorTileLayer from "ol/layer/VectorTile";
import {get as getProjection} from "ol/proj";

import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import type VectorTileSource from "@/lib/map/lib/VectorTileSource";
import type {OptionValue, Options} from "@/lib/map/types";
import {di, updateProxyObject} from "@/ol-proxy";

import VectorTileLayerDefinition from "../layer/VectorTileLayer";
import VectorTileSourceDefinition from "./VectorTileSource";

const FRAME_MS = 10;

/**
 * A layer that is configured the way a map does it, and draws its source again
 * whenever it has changed, like the OpenLayers renderer.
 */
function createMap() {
	di.injectDefinitions([
		VectorTileLayerDefinition,
		VectorTileSourceDefinition,
	]);
	const layer = new VectorTileLayer();
	const getSource = () => layer.getSource() as VectorTileSource | null;

	let options: Options | undefined;
	let drawnSource: VectorTileSource | null = null;
	let drawnRevision: number | undefined;
	let drawnTiles: VectorRenderTile[] = [];
	const map = {
		layer,
		getSource,
		isVisible: true,
		isTileMissing: (_x: number) => false,
		/** Time until a tile arrives. */
		latencyMs: 0,
		/** Seconds since the start at which tiles were requested. */
		requests: [] as number[],
		configure(sourceOptions: Options) {
			const newOptions: Options = {
				source: {
					type: "VectorTileSource",
					options: {
						url: "https://tiles.example/{z}/{x}/{y}.pbf",
						tileLoadFunction: loadTile as unknown as OptionValue,
						...sourceOptions,
					},
				},
			};
			updateProxyObject({
				di,
				oldObject: layer,
				oldDefinition: options && {type: "VectorTileLayer", options},
				newDefinition: {type: "VectorTileLayer", options: newOptions},
			});
			options = newOptions;
		},
		refresh: () => getSource()!.refresh(),
	};
	const startedAt = Date.now();

	function loadTile(tile: Tile) {
		const second = Math.round((Date.now() - startedAt) / 100) / 10;
		if (map.requests.at(-1) !== second) {
			map.requests.push(second);
		}
		const state = map.isTileMissing(tile.getTileCoord()[1]!)
			? TileState.ERROR
			: TileState.LOADED;
		if (map.latencyMs) {
			setTimeout(() => tile.setState(state), map.latencyMs);
		} else {
			tile.setState(state);
		}
	}

	setInterval(() => {
		const source = getSource();
		if (
			!source ||
			!map.isVisible ||
			(source === drawnSource && source.getRevision() === drawnRevision)
		) {
			return;
		}
		drawnTiles.forEach((tile) => tile.release());
		drawnSource = source;
		drawnRevision = source.getRevision();
		drawnTiles = [0, 1].map((x) =>
			source.getTile(1, x, 0, 1, getProjection("EPSG:3857")!),
		);
		drawnTiles.forEach((tile) => tile.load());
	}, FRAME_MS);

	return map;
}

/** Timers without the frames of the test map. */
const countTimers = () => vi.getTimerCount() - 1;

function setOnline(isOnline: boolean) {
	// eslint-disable-next-line n/no-unsupported-features/node-builtins -- the navigator of jsdom
	vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(isOnline);
}

const wait = (seconds: number) =>
	vi.advanceTimersByTimeAsync(seconds * 1000 + 5 * FRAME_MS);

describe("refreshing vector tiles", () => {
	beforeEach(() => {
		vi.useFakeTimers();
		// No random part.
		vi.spyOn(Math, "random").mockReturnValue(0);
	});

	afterEach(() => {
		vi.clearAllTimers();
		vi.useRealTimers();
		vi.restoreAllMocks();
	});

	it("follows `timer` and `doRefresh` of the layer configuration", async () => {
		const map = createMap();
		map.configure({timer: 1000, doRefresh: true});
		await wait(3);
		expect(map.requests).toEqual([0, 1, 2, 3]);
	});

	it.each([
		{timer: 1000},
		{doRefresh: true},
		{timer: 1000, doRefresh: false},
	])("loads its tiles once with %o", async (options) => {
		const map = createMap();
		map.configure(options);
		await wait(5);
		expect(map.requests).toEqual([0]);
	});

	it("follows later changes", async () => {
		const map = createMap();
		map.configure({timer: 1000, doRefresh: true});
		await wait(1);
		map.configure({timer: 1000, doRefresh: false});
		map.requests = [];
		await wait(5);
		// The change itself loads the tiles once more.
		expect(map.requests).toHaveLength(1);

		map.configure({timer: 2000, doRefresh: true});
		map.requests = [];
		await wait(4);
		expect(map.requests.length).toBeGreaterThanOrEqual(2);
	});

	it("rests while the map does not draw it, and catches up once", async () => {
		const map = createMap();
		map.configure({timer: 1000, doRefresh: true});
		await wait(0.5);
		map.isVisible = false;
		await wait(60);
		expect(map.requests).toEqual([0]);
		expect(countTimers()).toBe(0);

		map.isVisible = true;
		await wait(0.1);
		expect(map.requests).toHaveLength(2);
		await wait(1);
		expect(map.requests).toHaveLength(3);
	});

	it("waits longer while no tile can be loaded", async () => {
		const map = createMap();
		map.isTileMissing = () => true;
		map.configure({timer: 1000, doRefresh: true});
		await wait(2 + 4 + 8 + 8);
		expect(map.requests).toEqual([0, 2, 6, 14, 22]);

		map.isTileMissing = () => false;
		await wait(8);
		await wait(2);
		expect(map.requests.slice(5)).toEqual([30, 31, 32]);
	});

	it("keeps the interval when only some tiles are missing", async () => {
		const map = createMap();
		map.isTileMissing = (x) => x === 0;
		map.configure({timer: 1000, doRefresh: true});
		await wait(3);
		expect(map.requests).toEqual([0, 1, 2, 3]);
	});

	it("keeps the tiles on the map while the device is offline", async () => {
		const map = createMap();
		map.configure({timer: 1000, doRefresh: true});
		await wait(0.5);
		setOnline(false);
		await wait(5);
		expect(map.requests).toEqual([0]);
		setOnline(true);
		await wait(1);
		expect(map.requests).toHaveLength(2);
	});

	it("starts the interval again when the host refreshes", async () => {
		const map = createMap();
		map.configure({timer: 1000, doRefresh: true});
		await wait(0.5);
		map.refresh();
		await wait(1);
		expect(map.requests).toEqual([0, 0.6, 1.6]);
	});

	it.each([
		{removed: "timer", options: {doRefresh: true}},
		{removed: "doRefresh", options: {timer: 1000}},
		{removed: "both options", options: {}},
	])(
		"stops when the configuration has no $removed any more",
		async ({options}) => {
			const map = createMap();
			map.configure({timer: 1000, doRefresh: true});
			await wait(1);
			map.configure(options);
			await wait(0.5);
			map.requests = [];
			await wait(5);
			expect(map.requests).toEqual([]);
			expect(countTimers()).toBe(0);
		},
	);

	describe.each([{isOnline: true}, {isOnline: false}])(
		"without a layer (online: $isOnline)",
		({isOnline}) => {
			it.each<{
				name: string;
				end: (map: ReturnType<typeof createMap>) => void;
			}>([
				{name: "removed", end: ({layer}) => layer.dispose()},
				{name: "replaced", end: ({layer}) => layer.setSource(null)},
				{
					name: "disposed",
					end: ({getSource}) => getSource()!.dispose(),
				},
			])("has no timer once it is $name", async ({end}) => {
				const map = createMap();
				map.configure({timer: 1000, doRefresh: true});
				await wait(0.5);
				setOnline(isOnline);
				// Offline, the refresh that was due is put off again and again.
				await wait(1);
				const refresh = vi.spyOn(map.getSource()!, "refresh");
				expect(countTimers()).toBe(1);

				end(map);
				await vi.advanceTimersByTimeAsync(0);
				expect(countTimers()).toBe(0);
				await wait(60);
				expect(refresh).not.toHaveBeenCalled();
			});
		},
	);

	it("goes on while another layer shares the source", async () => {
		const map = createMap();
		map.configure({timer: 1000, doRefresh: true});
		await wait(0.5);
		const otherLayer = new VectorTileLayer({source: map.getSource()!});

		otherLayer.dispose();
		await wait(1);
		expect(map.requests).toHaveLength(2);
	});

	it("ignores late tiles of an earlier round", async () => {
		const map = createMap();
		map.latencyMs = 1500;
		map.configure({timer: 1000, doRefresh: true});
		await wait(1.1);
		// The tiles of the second round are on their way, and will be missing.
		expect(map.requests).toEqual([0, 1]);
		map.latencyMs = 100;
		map.isTileMissing = () => true;
		map.refresh();
		// Tiles of the first two rounds arrive during the wait for the next one,
		// which is that of a first failure.
		await wait(2.5);
		expect(map.requests).toEqual([0, 1, 1.2, 3.3]);
	});

	it("does not count tiles of an earlier address", async () => {
		const map = createMap();
		map.latencyMs = 600;
		map.configure({timer: 1000, doRefresh: true});
		await wait(0.3);
		map.latencyMs = 0;
		map.isTileMissing = () => true;
		map.configure({
			url: "https://new.example/{z}/{x}/{y}.pbf",
			timer: 1000,
			doRefresh: true,
		});
		await wait(2.5);
		// The next request follows the wait after a first failure, although tiles
		// of the old address have arrived in the meantime.
		expect(map.requests).toEqual([0, 0.4, 2.4]);
	});

	it("can refresh a source that has only a `tileUrlFunction`", () => {
		const map = createMap();
		map.configure({
			url: undefined,
			tileUrlFunction: (() =>
				"https://tiles.example/1.pbf") as unknown as OptionValue,
		});

		// The renderer of OpenLayers takes 0 for "not drawn yet".
		expect(map.getSource()!.getRevision()).toBeGreaterThan(0);
	});

	it("does not wait longer when the clock is set back", async () => {
		const map = createMap();
		map.configure({timer: 1000, doRefresh: true});
		await wait(0.5);
		const refresh = vi.spyOn(map.getSource()!, "refresh");

		vi.setSystemTime(Date.now() - 60 * 60_000);
		new VectorTileLayer({source: map.getSource()!});
		await wait(1.1);
		expect(refresh).toHaveBeenCalledOnce();
	});
});
