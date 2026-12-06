import {type IncomingMessage, type Server, createServer} from "node:http";

import {WORKER_OFFSCREEN_CANVAS} from "ol/has.js";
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
});
