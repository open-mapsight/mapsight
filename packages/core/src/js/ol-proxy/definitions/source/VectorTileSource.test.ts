import type Tile from "ol/Tile";
import TileState from "ol/TileState";
import type VectorRenderTile from "ol/VectorRenderTile";
import {get as getProjection} from "ol/proj";

import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import type VectorTileSource from "@/lib/map/lib/VectorTileSource";
import type {OptionValue, Options} from "@/lib/map/types";
import {updateProxyObject} from "@/ol-proxy";
import DependencyManager from "@/ol-proxy/DependencyManager";

import VectorTileSourceDefinition from "./VectorTileSource";

const FRAME_MS = 10;

/**
 * A source that is configured the way a layer does it, on a map that draws it
 * again whenever it has changed, like the OpenLayers renderer.
 */
function createMap() {
	const di = new DependencyManager();
	di.injectDefinitions([VectorTileSourceDefinition]);

	let source: VectorTileSource | undefined;
	let options: Options | undefined;
	let drawnRevision: number | undefined;
	let drawnTiles: VectorRenderTile[] = [];
	const map = {
		isVisible: true,
		isTileMissing: (_x: number) => false,
		/** Seconds since the start at which tiles were requested. */
		requests: [] as number[],
		configure(next: Options) {
			const newOptions: Options = {
				url: "https://tiles.example/{z}/{x}/{y}.pbf",
				tileLoadFunction: loadTile as unknown as OptionValue,
				...next,
			};
			updateProxyObject<VectorTileSource>({
				di,
				oldObject: source,
				oldDefinition: options && {type: "VectorTileSource", options},
				newDefinition: {type: "VectorTileSource", options: newOptions},
				adder: (created) => (source = created),
			});
			options = newOptions;
		},
		refresh: () => source!.refresh(),
	};
	const startedAt = Date.now();

	function loadTile(tile: Tile) {
		const second = Math.round((Date.now() - startedAt) / 100) / 10;
		if (map.requests.at(-1) !== second) {
			map.requests.push(second);
		}
		tile.setState(
			map.isTileMissing(tile.getTileCoord()[1]!)
				? TileState.ERROR
				: TileState.LOADED,
		);
	}

	setInterval(() => {
		if (
			!source ||
			!map.isVisible ||
			source.getRevision() === drawnRevision
		) {
			return;
		}
		drawnRevision = source.getRevision();
		drawnTiles.forEach((tile) => tile.release());
		drawnTiles = [0, 1].map((x) =>
			source!.getTile(1, x, 0, 1, getProjection("EPSG:3857")!),
		);
		drawnTiles.forEach((tile) => tile.load());
	}, FRAME_MS);

	return map;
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

	it("follows later changes without a new source", async () => {
		const map = createMap();
		map.configure({timer: 1000, doRefresh: true});
		await wait(1);
		map.configure({timer: 1000, doRefresh: false});
		map.requests = [];
		await wait(5);
		// Any change of the configuration draws the source again, once.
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
		// Only the frames of the test map are left.
		expect(vi.getTimerCount()).toBe(1);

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
		const onLine = vi
			// eslint-disable-next-line n/no-unsupported-features/node-builtins -- the navigator of jsdom
			.spyOn(window.navigator, "onLine", "get")
			.mockReturnValue(false);
		await wait(5);
		expect(map.requests).toEqual([0]);
		onLine.mockReturnValue(true);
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
});
