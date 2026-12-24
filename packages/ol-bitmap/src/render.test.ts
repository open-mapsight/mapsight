import {type IncomingMessage, type Server, createServer} from "node:http";

import Feature from "ol/Feature.js";
import Point from "ol/geom/Point.js";
import {WORKER_OFFSCREEN_CANVAS} from "ol/has.js";
import VectorLayer from "ol/layer/Vector.js";
import {fromLonLat} from "ol/proj.js";
import VectorSource from "ol/source/Vector.js";
import CircleStyle from "ol/style/Circle.js";
import Fill from "ol/style/Fill.js";
import Icon from "ol/style/Icon.js";
import Stroke from "ol/style/Stroke.js";
import Style from "ol/style/Style.js";
import Text from "ol/style/Text.js";

import {createCanvas, loadImage} from "@napi-rs/canvas";
import {afterAll, beforeAll, describe, expect, it, vi} from "vitest";

import {
	DEFAULT_USER_AGENT,
	createMapBitmapRenderer,
	renderPng,
} from "./index.ts";

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47]);

function paintTile(z: number, x: number, y: number): Buffer {
	const canvas = createCanvas(256, 256);
	const ctx = canvas.getContext("2d");
	ctx.fillStyle = `hsl(${(x * 47 + y * 19 + z) % 360} 50% 70%)`;
	ctx.fillRect(0, 0, 256, 256);
	return canvas.toBuffer("image/png");
}

function paintIcon(): Buffer {
	const canvas = createCanvas(32, 32);
	const ctx = canvas.getContext("2d");
	ctx.fillStyle = "#16a34a";
	ctx.beginPath();
	ctx.arc(16, 16, 12, 0, Math.PI * 2);
	ctx.fill();
	return canvas.toBuffer("image/png");
}

async function startTileServer(): Promise<{
	close: () => Promise<void>;
	origin: string;
	userAgents: string[];
}> {
	const userAgents: string[] = [];
	const iconPng = paintIcon();
	const server: Server = createServer((req: IncomingMessage, res) => {
		userAgents.push(String(req.headers["user-agent"] ?? ""));
		if (req.url === "/icon.png") {
			res.writeHead(200, {
				"access-control-allow-origin": "*",
				"content-type": "image/png",
			});
			res.end(iconPng);
			return;
		}
		const match = /^\/tiles\/(\d+)\/(\d+)\/(\d+)\.png$/.exec(req.url ?? "");
		if (!match) {
			res.writeHead(404);
			res.end();
			return;
		}
		const body = paintTile(
			Number(match[1]),
			Number(match[2]),
			Number(match[3]),
		);
		res.writeHead(200, {
			"access-control-allow-origin": "*",
			"content-type": "image/png",
		});
		res.end(body);
	});
	await new Promise<void>((resolve) => {
		server.listen(0, "127.0.0.1", resolve);
	});
	const port = (server.address() as {port: number}).port;
	return {
		origin: `http://127.0.0.1:${port}`,
		userAgents,
		close: () =>
			new Promise((resolve, reject) => {
				server.close((error) => (error ? reject(error) : resolve()));
			}),
	};
}

async function startServer(
	handler: Parameters<typeof createServer>[1],
): Promise<{close: () => Promise<void>; origin: string; server: Server}> {
	const server: Server = createServer(handler);
	await new Promise<void>((resolve) => {
		server.listen(0, "127.0.0.1", resolve);
	});
	const port = (server.address() as {port: number}).port;
	return {
		server,
		origin: `http://127.0.0.1:${port}`,
		close: () =>
			new Promise((resolve, reject) => {
				server.closeAllConnections();
				server.close((error) => (error ? reject(error) : resolve()));
			}),
	};
}

function poiCollection(count: number) {
	const features = Array.from({length: count}, (_, index) => ({
		type: "Feature" as const,
		properties: {n: index + 1},
		geometry: {
			type: "Point" as const,
			coordinates: [
				10.5 + (index % 10) * 0.004,
				52.27 - Math.floor(index / 10) * 0.0025,
			],
		},
	}));
	return {type: "FeatureCollection" as const, features};
}

const pointStyle = new Style({
	image: new CircleStyle({
		radius: 6,
		fill: new Fill({color: "#dc2626"}),
		stroke: new Stroke({color: "#fff", width: 2}),
	}),
});

describe("ol-bitmap", () => {
	let origin = "";
	let close: () => Promise<void>;
	let userAgents: string[] = [];

	beforeAll(async () => {
		const server = await startTileServer();
		origin = server.origin;
		close = server.close;
		userAgents = server.userAgents;
	});

	afterAll(async () => {
		await close();
	});

	it("activates the worker OffscreenCanvas path", () => {
		expect(WORKER_OFFSCREEN_CANVAS).toBe(true);
	});

	it("renders a PNG from local XYZ tiles and a point", async () => {
		const result = await renderPng({
			width: 320,
			height: 240,
			view: {center: [10.5218, 52.264], zoom: 14},
			layers: [
				{type: "xyz", url: `${origin}/tiles/{z}/{x}/{y}.png`},
				{
					type: "vector",
					style: pointStyle,
					features: poiCollection(1),
				},
			],
		});

		expect(result.mimeType).toBe("image/png");
		expect(result.width).toBe(320);
		expect(result.height).toBe(240);
		expect(result.buffer.subarray(0, 4).equals(PNG_MAGIC)).toBe(true);
		expect(result.buffer.length).toBeGreaterThan(800);
		expect(result.elapsedMs).toBeGreaterThan(0);
		expect(userAgents.some((value) => value === DEFAULT_USER_AGENT)).toBe(
			true,
		);
	});

	it("loads an Icon from a URL", async () => {
		const result = await renderPng({
			width: 320,
			height: 240,
			view: {center: [10.5218, 52.264], zoom: 14},
			layers: [
				{type: "xyz", url: `${origin}/tiles/{z}/{x}/{y}.png`},
				{
					type: "vector",
					style: new Style({
						image: new Icon({
							src: `${origin}/icon.png`,
							width: 32,
							height: 32,
						}),
					}),
					features: poiCollection(1),
				},
			],
		});

		expect(result.buffer.subarray(0, 4).equals(PNG_MAGIC)).toBe(true);
		expect(result.buffer.length).toBeGreaterThan(800);
	});

	it("queues vector features onto a reused renderer", async () => {
		const renderer = await createMapBitmapRenderer({
			width: 320,
			height: 240,
			view: {center: [10.5218, 52.264], zoom: 14},
			layers: [
				{type: "xyz", url: `${origin}/tiles/{z}/{x}/{y}.png`},
				{type: "vector", style: pointStyle},
			],
		});

		try {
			const tilesOnly = await renderer.render();
			renderer.setVectorFeatures(poiCollection(100));
			const withPois = await renderer.render();

			expect(tilesOnly.buffer.subarray(0, 4).equals(PNG_MAGIC)).toBe(
				true,
			);
			expect(withPois.buffer.length).toBeGreaterThan(
				tilesOnly.buffer.length,
			);
			expect(withPois.elapsedMs).toBeLessThan(2_000);
		} finally {
			renderer.dispose();
		}
	});

	it("rejects an unknown vector key", async () => {
		const renderer = await createMapBitmapRenderer({
			width: 64,
			height: 64,
			view: {center: [10.52, 52.26], zoom: 3},
			layers: [{type: "vector", key: "pois", style: pointStyle}],
		});
		try {
			expect(() =>
				renderer.setVectorFeatures(poiCollection(1), "other"),
			).toThrow(/no vector layer/);
		} finally {
			renderer.dispose();
		}
	});

	it("rejects render after dispose", async () => {
		const renderer = await createMapBitmapRenderer({
			width: 64,
			height: 64,
			view: {center: [10.52, 52.26], zoom: 3},
			layers: [],
		});
		renderer.dispose();
		await expect(renderer.render()).rejects.toThrow(/disposed/);
	});

	it("rejects failed tile responses when failOnTileError is enabled", async () => {
		const broken = createServer((_req, res) => {
			res.writeHead(502, {"content-type": "text/plain"});
			res.end("upstream error");
		});
		await new Promise<void>((resolve) => {
			broken.listen(0, "127.0.0.1", resolve);
		});
		const brokenPort = (broken.address() as {port: number}).port;
		try {
			await expect(
				renderPng({
					width: 128,
					height: 128,
					view: {center: [10.5218, 52.264], zoom: 14},
					failOnTileError: true,
					layers: [
						{
							type: "xyz",
							url: `http://127.0.0.1:${brokenPort}/tiles/{z}/{x}/{y}.png`,
						},
					],
				}),
			).rejects.toThrow(/tile load failed/);
		} finally {
			await new Promise<void>((resolve, reject) => {
				broken.close((error) => (error ? reject(error) : resolve()));
			});
		}
	});

	it("rejects invalid size", async () => {
		await expect(
			createMapBitmapRenderer({
				width: 0,
				height: 64,
				view: {center: [0, 0], zoom: 1},
				layers: [],
			}),
		).rejects.toThrow(/positive integers/);
	});
	it("retries tiles that failed on an earlier render of a reused renderer", async () => {
		const seen = new Set<string>();
		let hits = 0;
		const flaky = await startServer((req, res) => {
			hits += 1;
			const url = req.url ?? "";
			if (!seen.has(url)) {
				seen.add(url);
				res.writeHead(502, {"content-type": "text/plain"});
				res.end("upstream error");
				return;
			}
			res.writeHead(200, {"content-type": "image/png"});
			res.end(paintTile(1, 2, 3));
		});
		const renderer = await createMapBitmapRenderer({
			width: 128,
			height: 128,
			view: {center: [10.5218, 52.264], zoom: 14},
			failOnTileError: true,
			layers: [
				{type: "xyz", url: `${flaky.origin}/tiles/{z}/{x}/{y}.png`},
			],
		});
		try {
			await expect(renderer.render()).rejects.toThrow(/tile load failed/);
			const hitsAfterFailure = hits;
			const retried = await renderer.render();
			expect(retried.buffer.subarray(0, 4).equals(PNG_MAGIC)).toBe(true);
			expect(hits).toBeGreaterThan(hitsAfterFailure);
		} finally {
			renderer.dispose();
			await flaky.close();
		}
	});

	it("runs overlapping renders one at a time", async () => {
		const options = {
			width: 96,
			height: 96,
			view: {center: [10.5218, 52.264] as [number, number], zoom: 14},
			layers: [
				{type: "xyz" as const, url: `${origin}/tiles/{z}/{x}/{y}.png`},
			],
		};
		const renderer = await createMapBitmapRenderer(options);
		try {
			const [atZoom14, atZoom3] = await Promise.all([
				renderer.render(),
				renderer.render({zoom: 3}),
			]);
			const fresh = await renderPng(options);
			expect(atZoom14.buffer.equals(fresh.buffer)).toBe(true);
			expect(atZoom3.buffer.equals(atZoom14.buffer)).toBe(false);
		} finally {
			renderer.dispose();
		}
	});

	it("rejects an in-flight render as soon as the renderer is disposed", async () => {
		const hanging = await startServer(() => {
			// never respond
		});
		const renderer = await createMapBitmapRenderer({
			width: 64,
			height: 64,
			timeoutMs: 5000,
			view: {center: [10.5218, 52.264], zoom: 14},
			layers: [{type: "xyz", url: `${hanging.origin}/{z}/{x}/{y}.png`}],
		});
		try {
			const started = performance.now();
			const pending = renderer.render();
			setTimeout(() => renderer.dispose(), 50);
			await expect(pending).rejects.toThrow(/disposed/);
			expect(performance.now() - started).toBeLessThan(2000);
		} finally {
			renderer.dispose();
			await hanging.close();
		}
	});

	it("aborts tile loads that start before the first render on dispose", async () => {
		let opened = 0;
		let closed = 0;
		const hanging = await startServer((_request, response) => {
			opened += 1;
			response.on("close", () => {
				closed += 1;
			});
		});
		const renderer = await createMapBitmapRenderer({
			width: 64,
			height: 64,
			timeoutMs: 30_000,
			view: {center: [10.5218, 52.264], zoom: 14},
			layers: [{type: "xyz", url: `${hanging.origin}/{z}/{x}/{y}.png`}],
		});
		try {
			await vi.waitFor(() => expect(opened).toBeGreaterThan(0), {
				timeout: 2000,
			});
			renderer.dispose();
			await vi.waitFor(() => expect(closed).toBe(opened), {
				timeout: 2000,
			});
		} finally {
			renderer.dispose();
			await hanging.close();
		}
	});

	it("fills styles with native canvas gradients and patterns", async () => {
		const ctx = createCanvas(24, 24).getContext("2d");
		const gradient = ctx.createLinearGradient(0, 0, 24, 24);
		gradient.addColorStop(0, "#dc2626");
		gradient.addColorStop(1, "#2563eb");
		const tile = createCanvas(4, 4);
		tile.getContext("2d").fillRect(0, 0, 2, 2);
		const pattern = ctx.createPattern(tile, "repeat");
		const result = await renderPng({
			width: 96,
			height: 96,
			view: {center: [10.5, 52.27], zoom: 14},
			layers: [
				{
					type: "vector",
					style: [
						new Style({
							image: new CircleStyle({
								radius: 16,
								fill: new Fill({
									color: gradient,
								}),
							}),
						}),
						new Style({
							image: new CircleStyle({
								radius: 6,
								fill: new Fill({
									color: pattern as unknown as CanvasPattern,
								}),
							}),
						}),
					],
					features: poiCollection(1),
				},
			],
		});
		const image = await loadImage(result.buffer);
		const probe = createCanvas(96, 96).getContext("2d");
		probe.drawImage(image, 0, 0);
		// Inside the gradient circle, outside the pattern circle.
		expect(probe.getImageData(48 + 10, 48, 1, 1).data[3]).toBeGreaterThan(
			0,
		);
	});

	it("draws text in a named font without unhandled rejections", async () => {
		const unhandled: unknown[] = [];
		const onUnhandled = (reason: unknown) => {
			unhandled.push(reason);
		};
		process.on("unhandledRejection", onUnhandled);
		try {
			const result = await renderPng({
				width: 96,
				height: 96,
				view: {center: [10.5, 52.27], zoom: 14},
				layers: [
					{
						type: "vector",
						style: new Style({
							text: new Text({
								text: "A",
								font: "bold 24px Arial",
							}),
						}),
						features: poiCollection(1),
					},
				],
			});
			expect(result.buffer.subarray(0, 4).equals(PNG_MAGIC)).toBe(true);
			await new Promise((resolve) => setTimeout(resolve, 250));
			expect(unhandled).toEqual([]);
		} finally {
			process.off("unhandledRejection", onUnhandled);
		}
	});

	it("accepts legacy raster content types and reads the format from the header", async () => {
		const png = paintTile(0, 0, 0);
		const server = await startServer((req, res) => {
			const type = (req.url ?? "").startsWith("/x-png/")
				? "image/x-png"
				: "image/jpeg";
			res.writeHead(200, {"content-type": type});
			res.end(png);
		});
		try {
			for (const prefix of ["/x-png/", "/labelled-jpeg/"]) {
				const result = await renderPng({
					width: 64,
					height: 64,
					view: {center: [10.5218, 52.264], zoom: 14},
					failOnTileError: true,
					layers: [
						{
							type: "xyz",
							url: `${server.origin}${prefix}{z}/{x}/{y}.png`,
						},
					],
				});
				expect(result.buffer.subarray(0, 4).equals(PNG_MAGIC)).toBe(
					true,
				);
			}
		} finally {
			await server.close();
		}
	});

	it("rejects tiles without a raster content type or with oversized dimensions", async () => {
		const huge = Buffer.from(paintTile(0, 0, 0));
		huge.writeUInt32BE(5000, 16);
		const responses: Record<string, [Record<string, string>, Buffer]> = {
			"/missing/": [{}, paintTile(0, 0, 0)],
			"/svg/": [
				{"content-type": "image/svg+xml"},
				Buffer.from(
					'<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"/>',
				),
			],
			"/disguised/": [
				{"content-type": "image/png"},
				Buffer.from(
					'<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"/>',
				),
			],
			"/huge/": [{"content-type": "image/png"}, huge],
		};
		const server = await startServer((req, res) => {
			const prefix = Object.keys(responses).find((key) =>
				(req.url ?? "").startsWith(key),
			);
			const [headers, body] = responses[prefix ?? ""] ?? [
				{},
				Buffer.alloc(0),
			];
			res.writeHead(200, headers);
			res.end(body);
		});
		try {
			for (const [prefix, pattern] of [
				["/missing/", /content-type \(missing\)/],
				["/svg/", /content-type image\/svg\+xml/],
				["/disguised/", /not a PNG, JPEG, GIF, or WebP/],
				["/huge/", /exceed 4096px/],
			] as const) {
				await expect(
					renderPng({
						width: 64,
						height: 64,
						view: {center: [10.5218, 52.264], zoom: 14},
						failOnTileError: true,
						layers: [
							{
								type: "xyz",
								url: `${server.origin}${prefix}{z}/{x}/{y}.png`,
							},
						],
					}),
				).rejects.toThrow(pattern);
			}
		} finally {
			await server.close();
		}
	});

	it("preserves initial EPSG:3857 view.projection across reused render() calls without leaking overrides", async () => {
		const initialLonLat: [number, number] = [10.5, 52.27];
		const secondLonLat: [number, number] = [10.52, 52.26];
		const initialMercator = fromLonLat(initialLonLat) as [number, number];
		const secondMercator = fromLonLat(secondLonLat) as [number, number];
		const features = {
			type: "FeatureCollection" as const,
			features: [
				{
					type: "Feature" as const,
					properties: {},
					geometry: {
						type: "Point" as const,
						coordinates: secondLonLat,
					},
				},
			],
		};

		const renderer = await createMapBitmapRenderer({
			width: 96,
			height: 96,
			view: {
				center: initialMercator,
				zoom: 14,
				projection: "EPSG:3857",
			},
			layers: [{type: "vector", style: pointStyle, features}],
		});

		try {
			await renderer.render();
			// Subsequent render omits `projection` and passes EPSG:3857 coordinates.
			const reusedMercator = await renderer.render({
				center: secondMercator,
			});
			const expectedMercator = await renderPng({
				width: 96,
				height: 96,
				view: {
					center: secondMercator,
					zoom: 14,
					projection: "EPSG:3857",
				},
				layers: [{type: "vector", style: pointStyle, features}],
			});
			expect(reusedMercator.buffer.equals(expectedMercator.buffer)).toBe(
				true,
			);

			// Confirm the point is drawn at the center of the canvas (not shifted by a double fromLonLat).
			const image = await loadImage(reusedMercator.buffer);
			const probe = createCanvas(96, 96).getContext("2d");
			probe.drawImage(image, 0, 0);
			expect(probe.getImageData(48, 48, 1, 1).data[3]).toBeGreaterThan(0);

			// An explicit per-call projection override applies to that call only and does not leak.
			const overriddenLonLat = await renderer.render({
				center: initialLonLat,
				projection: "EPSG:4326",
			});
			expect(
				overriddenLonLat.buffer.equals(expectedMercator.buffer),
			).toBe(false);

			const afterOverride = await renderer.render({
				center: secondMercator,
			});
			expect(afterOverride.buffer.equals(expectedMercator.buffer)).toBe(
				true,
			);
		} finally {
			renderer.dispose();
		}
	});

	it.each([
		["EPSG:3857", [1_000_000, 6_800_000]],
		["epsg:3857", [1_000_000, 6_800_000]],
		["EPSG:32632", [498_843.4, 5_760_961.2]],
		["EPSG:4326", [8.983_153, 51.999_306]],
		[undefined, [8.983_153, 51.999_306]],
	] as const)(
		"reads view.center in the projection %s",
		async (projection, center) => {
			const renderer = await createMapBitmapRenderer({
				width: 40,
				height: 40,
				view: {center: [...center], projection, resolution: 10},
				layers: [
					{
						type: "vector",
						features: [
							new Feature(new Point([1_000_000, 6_800_000])),
						],
						style: new Style({
							image: new CircleStyle({
								radius: 8,
								fill: new Fill({color: "#ff0000"}),
							}),
						}),
					},
				],
			});
			try {
				const {buffer} = await renderer.render();
				const image = await loadImage(buffer);
				const ctx = createCanvas(40, 40).getContext("2d");
				ctx.drawImage(image, 0, 0);
				expect([...ctx.getImageData(20, 20, 1, 1).data]).toEqual([
					255, 0, 0, 255,
				]);
			} finally {
				renderer.dispose();
			}
		},
	);

	it("rejects unknown projections and impossible centers", async () => {
		const create = (view: {
			center: [number, number];
			projection?: string;
		}) =>
			createMapBitmapRenderer({
				width: 40,
				height: 40,
				view: {...view, zoom: 5},
				layers: [],
			});

		await expect(
			create({center: [400_000, 5_700_000], projection: "EPSG:99999"}),
		).rejects.toThrow('unknown view.projection "EPSG:99999"');
		await expect(create({center: [400_000, 5_700_000]})).rejects.toThrow(
			"is not a valid EPSG:4326 coordinate",
		);

		const renderer = await create({center: [10, 52]});
		try {
			await expect(
				renderer.render({center: [400_000, 5_700_000]}),
			).rejects.toThrow("is not a valid EPSG:4326 coordinate");
			await expect(renderer.render()).resolves.toMatchObject({width: 40});
		} finally {
			renderer.dispose();
		}
	});

	it("rejects the render when a style function throws", async () => {
		let isBroken = true;
		const renderer = await createMapBitmapRenderer({
			width: 40,
			height: 40,
			view: {center: [0, 0], zoom: 5},
			layers: [
				{
					type: "vector",
					features: [new Feature(new Point([0, 0]))],
					style: () => {
						if (isBroken) {
							throw new Error("broken style");
						}
						return new Style();
					},
				},
			],
		});
		try {
			await expect(renderer.render()).rejects.toThrow("broken style");
			isBroken = false;
			await expect(renderer.render()).resolves.toMatchObject({width: 40});
		} finally {
			renderer.dispose();
		}
	});

	it("scales PNG dimensions and renders centered markers across integer and fractional pixelRatios", async () => {
		const center: [number, number] = [10.5, 52.27];
		const cssRadius = 10;
		const centeredMarker = {
			type: "FeatureCollection" as const,
			features: [
				{
					type: "Feature" as const,
					properties: {},
					geometry: {type: "Point" as const, coordinates: center},
				},
			],
		};
		const redCircleStyle = new Style({
			image: new CircleStyle({
				radius: cssRadius,
				fill: new Fill({color: "#ff0000"}),
			}),
		});

		async function measureRedMarker(buffer: Buffer, w: number, h: number) {
			const image = await loadImage(buffer);
			const probe = createCanvas(w, h).getContext("2d");
			probe.drawImage(image, 0, 0);
			const {data} = probe.getImageData(0, 0, w, h);
			let minX = w;
			let maxX = -1;
			let minY = h;
			let maxY = -1;
			let count = 0;
			for (let y = 0; y < h; y += 1) {
				for (let x = 0; x < w; x += 1) {
					const offset = (y * w + x) * 4;
					const r = data[offset] ?? 0;
					const g = data[offset + 1] ?? 0;
					const b = data[offset + 2] ?? 0;
					const a = data[offset + 3] ?? 0;
					if (a > 200 && r > 200 && g < 50 && b < 50) {
						count += 1;
						minX = Math.min(minX, x);
						maxX = Math.max(maxX, x);
						minY = Math.min(minY, y);
						maxY = Math.max(maxY, y);
					}
				}
			}
			// Corner pixel must remain pure white background, not red.
			const corner = probe.getImageData(0, 0, 1, 1).data;
			return {
				corner: [corner[0], corner[1], corner[2]],
				count,
				centerX: (minX + maxX + 1) / 2,
				centerY: (minY + maxY + 1) / 2,
				radiusX: (maxX - minX + 1) / 2,
				radiusY: (maxY - minY + 1) / 2,
			};
		}

		for (const testCase of [
			{
				width: 100,
				height: 80,
				pixelRatio: 2,
				expectedWidth: 200,
				expectedHeight: 160,
			},
			{
				width: 101,
				height: 81,
				pixelRatio: 1.5,
				expectedWidth: 152,
				expectedHeight: 122,
			},
			{
				width: 100,
				height: 80,
				pixelRatio: 1.2,
				expectedWidth: 120,
				expectedHeight: 96,
			},
		]) {
			const renderer = await createMapBitmapRenderer({
				width: testCase.width,
				height: testCase.height,
				pixelRatio: testCase.pixelRatio,
				background: "#ffffff",
				view: {center, zoom: 14},
				layers: [
					{
						type: "vector",
						style: redCircleStyle,
						features: centeredMarker,
					},
				],
			});
			try {
				// Render twice to verify reused renders keep the same center and scale.
				await renderer.render();
				const result = await renderer.render();

				expect(result.width).toBe(testCase.expectedWidth);
				expect(result.height).toBe(testCase.expectedHeight);
				expect(result.buffer.readUInt32BE(16)).toBe(
					testCase.expectedWidth,
				);
				expect(result.buffer.readUInt32BE(20)).toBe(
					testCase.expectedHeight,
				);

				const marker = await measureRedMarker(
					result.buffer,
					testCase.expectedWidth,
					testCase.expectedHeight,
				);
				expect(marker.corner).toEqual([255, 255, 255]);
				expect(marker.count).toBeGreaterThan(0);
				expect(
					Math.abs(marker.centerX - testCase.expectedWidth / 2),
				).toBeLessThanOrEqual(1);
				expect(
					Math.abs(marker.centerY - testCase.expectedHeight / 2),
				).toBeLessThanOrEqual(1);
				expect(
					Math.abs(marker.radiusX - cssRadius * testCase.pixelRatio),
				).toBeLessThanOrEqual(1);
				expect(
					Math.abs(marker.radiusY - cssRadius * testCase.pixelRatio),
				).toBeLessThanOrEqual(1);
			} finally {
				renderer.dispose();
			}
		}
	});

	it("does not double-scale ctx.transform inside a layer postrender listener at 2x pixelRatio", async () => {
		const layer = new VectorLayer({
			source: new VectorSource(),
		});
		layer.on("postrender", (event) => {
			const ctx = event.context as CanvasRenderingContext2D | undefined;
			if (!ctx) {
				return;
			}
			ctx.save();
			ctx.setTransform(1, 0, 0, 1, 0, 0);
			ctx.transform(1, 0, 0, 1, 10, 10);
			ctx.fillStyle = "#00ff00";
			ctx.fillRect(0, 0, 6, 6);
			ctx.restore();
		});

		const result = await renderPng({
			width: 100,
			height: 80,
			pixelRatio: 2,
			background: "#ffffff",
			view: {center: [10.5, 52.27], zoom: 14},
			layers: [{type: "layer", layer}],
		});

		expect(result.width).toBe(200);
		expect(result.height).toBe(160);
		const image = await loadImage(result.buffer);
		const probe = createCanvas(200, 160).getContext("2d");
		probe.drawImage(image, 0, 0);
		const {data} = probe.getImageData(0, 0, 200, 160);
		let minX = 200;
		let maxX = -1;
		let minY = 160;
		let maxY = -1;
		let greenPixels = 0;
		for (let y = 0; y < 160; y += 1) {
			for (let x = 0; x < 200; x += 1) {
				const offset = (y * 200 + x) * 4;
				const r = data[offset] ?? 0;
				const g = data[offset + 1] ?? 0;
				const b = data[offset + 2] ?? 0;
				if (g > 200 && r < 50 && b < 50) {
					greenPixels += 1;
					minX = Math.min(minX, x);
					maxX = Math.max(maxX, x);
					minY = Math.min(minY, y);
					maxY = Math.max(maxY, y);
				}
			}
		}
		expect(greenPixels).toBe(36);
		expect([minX, minY, maxX, maxY]).toEqual([10, 10, 15, 15]);
	});
});
