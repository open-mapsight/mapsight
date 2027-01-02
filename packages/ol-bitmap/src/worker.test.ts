import {execFile} from "node:child_process";
import {
	type IncomingMessage,
	type Server,
	type ServerResponse,
	createServer,
} from "node:http";
import {fileURLToPath} from "node:url";
import {promisify} from "node:util";
import {deflateSync} from "node:zlib";

import {afterAll, beforeAll, describe, expect, it} from "vitest";

import {
	validateWorkerRenderRequest,
	verifyPngDimensions,
} from "./worker-protocol.ts";
import {
	MapBitmapWorkerError,
	createMapBitmapWorkerPool,
	normalizeOriginList,
	tilePathPatternForTemplate,
} from "./worker.ts";

const execFileAsync = promisify(execFile);
const WORKER_ENTRY_MODULE = fileURLToPath(
	new URL("./worker.ts", import.meta.url),
);

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function crc32(buffer: Buffer): number {
	let crc = 0xffffffff;
	for (let i = 0; i < buffer.length; i += 1) {
		crc ^= buffer[i] as number;
		for (let j = 0; j < 8; j += 1) {
			crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
		}
	}
	return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
	const typeBuf = Buffer.from(type, "ascii");
	const len = Buffer.alloc(4);
	len.writeUInt32BE(data.length, 0);
	const crc = Buffer.alloc(4);
	crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
	return Buffer.concat([len, typeBuf, data, crc]);
}

/** Generate a tiny solid RGBA PNG without loading `@napi-rs/canvas` in the parent. */
function solidPng(
	width: number,
	height: number,
	r: number,
	g: number,
	b: number,
): Buffer {
	const ihdr = Buffer.alloc(13);
	ihdr.writeUInt32BE(width, 0);
	ihdr.writeUInt32BE(height, 4);
	ihdr[8] = 8; // bit depth
	ihdr[9] = 6; // RGBA
	const rowLen = 1 + width * 4;
	const raw = Buffer.alloc(rowLen * height);
	for (let y = 0; y < height; y += 1) {
		const row = y * rowLen;
		raw[row] = 0;
		for (let x = 0; x < width; x += 1) {
			const px = row + 1 + x * 4;
			raw[px] = r;
			raw[px + 1] = g;
			raw[px + 2] = b;
			raw[px + 3] = 255;
		}
	}
	return Buffer.concat([
		PNG_MAGIC,
		pngChunk("IHDR", ihdr),
		pngChunk("IDAT", deflateSync(raw)),
		pngChunk("IEND", Buffer.alloc(0)),
	]);
}

type TileMode = "empty" | "hang" | "html" | "ok" | "redirect" | "status502";

async function startTestServers(): Promise<{
	close: () => Promise<void>;
	honeypotHits: () => number;
	honeypotOrigin: string;
	setMode: (mode: TileMode) => void;
	tileOrigin: string;
	tileRequests: () => string[];
}> {
	let mode: TileMode = "ok";
	let honeypotCount = 0;
	const requests: string[] = [];
	const tilePng = solidPng(256, 256, 180, 210, 235);
	const openHangResponses = new Set<ServerResponse>();

	const honeypot: Server = createServer((_req, res) => {
		honeypotCount += 1;
		res.writeHead(200, {"content-type": "image/png"});
		res.end(tilePng);
	});
	await new Promise<void>((resolve) => {
		honeypot.listen(0, "127.0.0.1", resolve);
	});
	const honeypotPort = (honeypot.address() as {port: number}).port;
	const honeypotOrigin = `http://127.0.0.1:${honeypotPort}`;

	const tiles: Server = createServer((req: IncomingMessage, res) => {
		requests.push(req.url ?? "");
		if (mode === "hang") {
			openHangResponses.add(res);
			res.on("close", () => openHangResponses.delete(res));
			return;
		}
		if (mode === "status502") {
			res.writeHead(502, {"content-type": "text/plain"});
			res.end("upstream failed");
			return;
		}
		if (mode === "html") {
			res.writeHead(200, {"content-type": "text/html; charset=utf-8"});
			res.end("<html>error page</html>");
			return;
		}
		if (mode === "empty") {
			res.writeHead(200, {"content-type": "image/png"});
			res.end();
			return;
		}
		if (mode === "redirect") {
			res.writeHead(302, {location: `${honeypotOrigin}/tiles/0/0/0.png`});
			res.end();
			return;
		}
		const match = /^\/tiles\/(\d+)\/(\d+)\/(\d+)\.png$/.exec(req.url ?? "");
		if (!match) {
			res.writeHead(404);
			res.end();
			return;
		}
		res.writeHead(200, {
			"access-control-allow-origin": "*",
			"content-type": "image/png",
		});
		res.end(tilePng);
	});
	await new Promise<void>((resolve) => {
		tiles.listen(0, "127.0.0.1", resolve);
	});
	const tilePort = (tiles.address() as {port: number}).port;
	const tileOrigin = `http://127.0.0.1:${tilePort}`;

	return {
		tileOrigin,
		honeypotOrigin,
		setMode(next) {
			mode = next;
		},
		honeypotHits: () => honeypotCount,
		tileRequests: () => [...requests],
		async close() {
			for (const res of openHangResponses) {
				res.destroy();
			}
			openHangResponses.clear();
			await Promise.all([
				new Promise<void>((resolve, reject) => {
					tiles.close((err) => (err ? reject(err) : resolve()));
				}),
				new Promise<void>((resolve, reject) => {
					honeypot.close((err) => (err ? reject(err) : resolve()));
				}),
			]);
		},
	};
}

function isPidAlive(pid: number): boolean {
	try {
		process.kill(pid, 0);
		return true;
	} catch {
		return false;
	}
}

describe("ol-bitmap worker pool", () => {
	let tileOrigin = "";
	let honeypotOrigin = "";
	let setMode: (mode: TileMode) => void = () => {};
	let honeypotHits: () => number = () => 0;
	let closeServers: () => Promise<void> = async () => {};

	beforeAll(async () => {
		const servers = await startTestServers();
		tileOrigin = servers.tileOrigin;
		honeypotOrigin = servers.honeypotOrigin;
		setMode = servers.setMode;
		honeypotHits = servers.honeypotHits;
		closeServers = servers.close;
	});

	afterAll(async () => {
		await closeServers();
	});

	it("validates origins and tile path templates", () => {
		expect(
			normalizeOriginList([
				"https://tiles.example.tld",
				"http://127.0.0.1:8080",
			]),
		).toEqual(["https://tiles.example.tld", "http://127.0.0.1:8080"]);
		expect(() =>
			normalizeOriginList(["https://tiles.example.tld/path"]),
		).toThrow(/bare http\(s\)/);
		expect(() => normalizeOriginList(["file:///etc/passwd"])).toThrow(
			/bare http\(s\)/,
		);

		const pattern = tilePathPatternForTemplate(
			"https://tiles.example.tld/maps/{z}/{x}/{y}.png",
		);
		expect(pattern.test("/maps/14/8622/5411.png")).toBe(true);
		expect(pattern.test("/maps/14/8622/5411.png?token=1")).toBe(false);
		expect(pattern.test("/maps/99/8622/5411.png")).toBe(false);
		expect(pattern.test("/maps/24/12345678/5411.png")).toBe(true);
		expect(pattern.test("/maps/30/1073741823/1073741823.png")).toBe(true);
		expect(pattern.test("/maps/31/0/0.png")).toBe(false);
		expect(pattern.test("/other/14/8622/5411.png")).toBe(false);

		// TMS inverted Y (`{-y}`) and `{a-c}` / `{0-3}` subdomain range templates.
		const tmsPattern = tilePathPatternForTemplate(
			"https://tiles.example.tld/tms/{z}/{x}/{-y}.png",
		);
		expect(tmsPattern.test("/tms/14/8622/10972.png")).toBe(true);
		expect(tmsPattern.test("/tms/14/8622/-1.png")).toBe(false);
		expect(tmsPattern.test("/tms/31/0/0.png")).toBe(false);

		const alphaSubdomainPattern = tilePathPatternForTemplate(
			"https://{a-c}.tiles.example.tld/maps/{z}/{x}/{y}.png",
		);
		expect(alphaSubdomainPattern.test("/maps/14/8622/5411.png")).toBe(true);
		expect(alphaSubdomainPattern.test("/maps/31/8622/5411.png")).toBe(
			false,
		);

		const numericSubdomainTmsPattern = tilePathPatternForTemplate(
			"https://tile-{0-3}.example.tld:8443/tms/{z}/{x}/{-y}.webp",
		);
		expect(numericSubdomainTmsPattern.test("/tms/0/0/0.webp")).toBe(true);
		expect(numericSubdomainTmsPattern.test("/tms/14/12/34.png")).toBe(
			false,
		);

		const pathRangePattern = tilePathPatternForTemplate(
			"https://tiles.example.tld/{0-2}/{z}/{x}/{y}.png",
		);
		expect(pathRangePattern.test("/0/14/1/2.png")).toBe(true);
		expect(pathRangePattern.test("/2/14/1/2.png")).toBe(true);
		expect(pathRangePattern.test("/3/14/1/2.png")).toBe(false);

		// Invalid template cases must throw cleanly.
		for (const badTemplate of [
			"https://tiles.example.tld/maps/{z}/{x}/y.png",
			"https://tiles.example.tld/maps/{z}/{y}.png",
			"https://tiles.example.tld/maps/{x}/{y}.png",
			"https://{c-a}.tiles.example.tld/{z}/{x}/{y}.png",
			"https://{3-1}.tiles.example.tld/{z}/{x}/{y}.png",
			"https://{0-99}.tiles.example.tld/{z}/{x}/{y}.png",
			"https://{a-c}.{0-1}.tiles.example.tld/{z}/{x}/{y}.png",
			"https://{foo}.tiles.example.tld/{z}/{x}/{y}.png",
			"https://user:pass@{a-c}.tiles.example.tld/{z}/{x}/{y}.png",
			"https://{a-c}.tiles.example.tld/{z}/{x}/{y}.png?token=1",
			"https://{a-c}.tiles.example.tld/{z}/{x}/{y}.png?",
			"https://{a-c}.tiles.example.tld/{z}/{x}/{y}.png#frag",
			"https://{a-c}.tiles.example.tld/{z}/{x}/{y}.png#",
			"ftp://tiles.example.tld/{z}/{x}/{y}.png",
			"https://{z}.tiles.example.tld/{x}/{y}.png",
		]) {
			expect(() => tilePathPatternForTemplate(badTemplate)).toThrow();
		}

		// Subdomain ranges and `{-y}` expand consistently in request origin validation.
		const baseValidRequest = {
			width: 64,
			height: 64,
			view: {center: [8.54, 47.37], zoom: 14},
		};
		expect(() =>
			validateWorkerRenderRequest(
				{
					...baseValidRequest,
					layers: [
						{
							type: "xyz",
							url: "https://{a-c}.tiles.example.tld/tms/{z}/{x}/{-y}.png",
						},
					],
				},
				[
					"https://a.tiles.example.tld",
					"https://b.tiles.example.tld",
					"https://c.tiles.example.tld",
				],
			),
		).not.toThrow();

		expect(() =>
			validateWorkerRenderRequest(
				{
					...baseValidRequest,
					layers: [
						{
							type: "xyz",
							url: "https://{a-c}.tiles.example.tld/tms/{z}/{x}/{-y}.png",
						},
					],
				},
				["https://a.tiles.example.tld", "https://b.tiles.example.tld"],
			),
		).toThrow(/not in allowedTileOrigins/);

		expect(() =>
			validateWorkerRenderRequest(
				{
					...baseValidRequest,
					layers: [
						{
							type: "xyz",
							url: "https://tile-{0-3}.example.tld/{z}/{x}/{y}.png",
						},
					],
				},
				[
					"https://tile-0.example.tld",
					"https://tile-1.example.tld",
					"https://tile-2.example.tld",
					"https://tile-3.example.tld",
				],
			),
		).not.toThrow();

		expect(() =>
			validateWorkerRenderRequest(
				{
					...baseValidRequest,
					layers: [
						{
							type: "xyz",
							url: "https://tile-{0-3}.example.tld/{z}/{x}/{y}.png#",
						},
					],
				},
				[
					"https://tile-0.example.tld",
					"https://tile-1.example.tld",
					"https://tile-2.example.tld",
					"https://tile-3.example.tld",
				],
			),
		).toThrow(/without credentials, query, or fragment/);
	});

	it("renders TMS {-y} tiles through the worker pool with tilePathPatternForTemplate", async () => {
		const template = `${tileOrigin}/tiles/{z}/{x}/{-y}.png`;
		const pool = createMapBitmapWorkerPool({
			allowedTileOrigins: [tileOrigin],
			allowedTilePathPatterns: [tilePathPatternForTemplate(template)],
			timeoutMs: 8000,
		});
		try {
			const bitmap = await pool.render({
				width: 96,
				height: 96,
				view: {center: [8.54, 47.37], zoom: 14},
				layers: [{type: "xyz", url: template}],
			});
			expect(bitmap.width).toBe(96);
			expect(bitmap.height).toBe(96);
			expect(bitmap.buffer.subarray(0, 8).equals(PNG_MAGIC)).toBe(true);
		} finally {
			await pool.close();
		}
	});

	it("renders tiles and vector geometries without loading OL/canvas in the parent", async () => {
		const probe = await execFileAsync(process.execPath, [
			"--input-type=module",
			"-e",
			`import {createMapBitmapWorkerPool} from ${JSON.stringify(WORKER_ENTRY_MODULE)};
			console.log(JSON.stringify({
				hasPool: typeof createMapBitmapWorkerPool === "function",
				hasOffscreenCanvas: "OffscreenCanvas" in globalThis,
				hasWindow: "window" in globalThis,
			}));`,
		]);
		expect(JSON.parse(probe.stdout.trim())).toEqual({
			hasPool: true,
			hasOffscreenCanvas: false,
			hasWindow: false,
		});

		const template = `${tileOrigin}/tiles/{z}/{x}/{y}.png`;
		const pool = createMapBitmapWorkerPool({
			allowedTileOrigins: [tileOrigin],
			allowedTilePathPatterns: [tilePathPatternForTemplate(template)],
			timeoutMs: 8000,
		});

		try {
			const bitmap = await pool.render({
				width: 320,
				height: 200,
				background: "#e2e8f0",
				view: {center: [8.54, 47.37], zoom: 14},
				layers: [
					{type: "xyz", url: template, maxZoom: 18},
					{
						type: "vector",
						style: {
							fillColor: "rgba(220, 38, 38, 0.25)",
							strokeColor: "#dc2626",
							strokeWidth: 4,
							haloColor: "#ffffff",
							pointRadius: 8,
						},
						features: {
							type: "FeatureCollection",
							features: [
								{
									type: "Feature",
									properties: {},
									geometry: {
										type: "Point",
										coordinates: [8.54, 47.37],
									},
								},
								{
									type: "Feature",
									properties: {},
									geometry: {
										type: "LineString",
										coordinates: [
											[8.538, 47.369],
											[8.542, 47.371],
										],
									},
								},
								{
									type: "Feature",
									properties: {},
									geometry: {
										type: "Polygon",
										coordinates: [
											[
												[8.539, 47.3695],
												[8.541, 47.3695],
												[8.541, 47.3705],
												[8.539, 47.3705],
												[8.539, 47.3695],
											],
										],
									},
								},
							],
						},
					},
				],
			});

			expect(bitmap.mimeType).toBe("image/png");
			expect(bitmap.width).toBe(320);
			expect(bitmap.height).toBe(200);
			expect(bitmap.buffer.subarray(0, 8).equals(PNG_MAGIC)).toBe(true);
			expect(bitmap.buffer.readUInt32BE(16)).toBe(320);
			expect(bitmap.buffer.readUInt32BE(20)).toBe(200);
			expect(bitmap.buffer.length).toBeGreaterThan(1000);
			expect(pool.stats().completed).toBe(1);
		} finally {
			const pids = pool.workerPids();
			await pool.close();
			for (const pid of pids) {
				expect(isPidAlive(pid)).toBe(false);
			}
		}
	});

	it("fails closed on HTTP 502, text/html, empty tiles, and disallowed egress/redirects", async () => {
		const template = `${tileOrigin}/tiles/{z}/{x}/{y}.png`;
		const pool = createMapBitmapWorkerPool({
			allowedTileOrigins: [tileOrigin],
			allowedTilePathPatterns: [tilePathPatternForTemplate(template)],
			breakerThreshold: 20,
			timeoutMs: 6000,
		});

		const baseRequest = {
			width: 160,
			height: 120,
			view: {center: [8.54, 47.37] as [number, number], zoom: 14},
		};

		try {
			await pool.waitForReady();

			for (const mode of [
				"status502",
				"html",
				"empty",
				"redirect",
			] as const) {
				setMode(mode);
				await expect(
					pool.render({
						...baseRequest,
						layers: [{type: "xyz", url: template}],
					}),
				).rejects.toMatchObject({
					name: "MapBitmapWorkerError",
					code: "render-error",
				});
			}

			// Disallowed origin and disallowed path on allowed origin must fail
			// closed as caller errors that do not count against the breaker.
			setMode("ok");
			const failuresBefore = pool.stats().breaker.consecutiveFailures;
			await expect(
				pool.render({
					...baseRequest,
					layers: [
						{
							type: "xyz",
							url: `${honeypotOrigin}/tiles/{z}/{x}/{y}.png`,
						},
					],
				}),
			).rejects.toMatchObject({code: "invalid-request"});

			await expect(
				pool.render({
					...baseRequest,
					layers: [
						{
							type: "xyz",
							url: `${tileOrigin}/secret/{z}/{x}/{y}.png`,
						},
					],
				}),
			).rejects.toMatchObject({code: "invalid-request"});

			// A refused path is a caller error even when tile errors are tolerated.
			await expect(
				pool.render({
					...baseRequest,
					failOnTileError: false,
					layers: [
						{
							type: "xyz",
							url: `${tileOrigin}/secret/{z}/{x}/{y}.png`,
						},
					],
				}),
			).rejects.toMatchObject({code: "invalid-request"});

			expect(honeypotHits()).toBe(0);
			expect(pool.stats().breaker.consecutiveFailures).toBe(
				failuresBefore,
			);

			// Recovery on valid tile source immediately succeeds
			const recovered = await pool.render({
				...baseRequest,
				layers: [{type: "xyz", url: template}],
			});
			expect(recovered.width).toBe(160);
			expect(recovered.height).toBe(120);
		} finally {
			setMode("ok");
			await pool.close();
		}
	});

	it("aborts slow tiles and SIGKILLs a wedged worker past its hard deadline", async () => {
		const template = `${tileOrigin}/tiles/{z}/{x}/{y}.png`;
		const pool = createMapBitmapWorkerPool({
			allowedTileOrigins: [tileOrigin],
			allowedTilePathPatterns: [tilePathPatternForTemplate(template)],
			breakerThreshold: 5,
			timeoutMs: 6000,
		});

		try {
			await pool.waitForReady();
			const [firstPid] = pool.workerPids();
			expect(firstPid).toBeGreaterThan(0);

			// Cooperative soft timeout when tiles stall
			setMode("hang");
			await expect(
				pool.render({
					width: 128,
					height: 128,
					timeoutMs: 450,
					view: {center: [8.54, 47.37], zoom: 14},
					layers: [{type: "xyz", url: template}],
				}),
			).rejects.toMatchObject({
				name: "MapBitmapWorkerError",
				code: "timeout",
			});

			// Frozen worker (SIGSTOP) cannot fire JS timers: parent must SIGKILL and respawn
			setMode("ok");
			process.kill(firstPid as number, "SIGSTOP");
			await expect(
				pool.render({
					width: 128,
					height: 128,
					timeoutMs: 350,
					view: {center: [8.54, 47.37], zoom: 14},
					layers: [{type: "xyz", url: template}],
				}),
			).rejects.toMatchObject({
				name: "MapBitmapWorkerError",
				code: "timeout",
			});

			await pool.waitForReady(8000);
			const [secondPid] = pool.workerPids();
			expect(secondPid).toBeGreaterThan(0);
			expect(secondPid).not.toBe(firstPid);
			expect(pool.stats().timeouts).toBe(2);

			const bitmap = await pool.render({
				width: 128,
				height: 128,
				view: {center: [8.54, 47.37], zoom: 14},
				layers: [{type: "xyz", url: template}],
			});
			expect(bitmap.width).toBe(128);
		} finally {
			setMode("ok");
			await pool.close();
		}
	});

	it("recovers from external SIGKILL crashes and opens/closes the circuit breaker", async () => {
		const template = `${tileOrigin}/tiles/{z}/{x}/{y}.png`;
		const pool = createMapBitmapWorkerPool({
			allowedTileOrigins: [tileOrigin],
			allowedTilePathPatterns: [tilePathPatternForTemplate(template)],
			breakerThreshold: 2,
			breakerCooldownMs: 250,
			timeoutMs: 6000,
		});

		try {
			await pool.waitForReady();
			const [pid] = pool.workerPids();
			setMode("hang");
			const midRender = pool.render({
				width: 128,
				height: 128,
				view: {center: [8.54, 47.37], zoom: 14},
				layers: [{type: "xyz", url: template}],
			});
			process.kill(pid as number, "SIGKILL");
			await expect(midRender).rejects.toMatchObject({
				name: "MapBitmapWorkerError",
				code: "crash",
			});
			await pool.waitForReady(8000);
			expect(pool.workerPids()[0]).not.toBe(pid);
			expect(pool.stats().crashes).toBe(1);

			setMode("ok");
			const afterCrash = await pool.render({
				width: 128,
				height: 128,
				view: {center: [8.54, 47.37], zoom: 14},
				layers: [{type: "xyz", url: template}],
			});
			expect(afterCrash.width).toBe(128);

			// Trigger 2 consecutive failures to trip the circuit breaker
			setMode("status502");
			for (let i = 0; i < 2; i += 1) {
				await expect(
					pool.render({
						width: 128,
						height: 128,
						view: {center: [8.54, 47.37], zoom: 14},
						layers: [{type: "xyz", url: template}],
					}),
				).rejects.toBeInstanceOf(MapBitmapWorkerError);
			}

			expect(pool.stats().breaker.state).toBe("open");

			// Immediate call short-circuits without hitting the worker
			await expect(
				pool.render({
					width: 128,
					height: 128,
					view: {center: [8.54, 47.37], zoom: 14},
					layers: [{type: "xyz", url: template}],
				}),
			).rejects.toMatchObject({code: "breaker-open"});

			// Wait for cooldown, restore tiles, and confirm half-open -> closed recovery
			setMode("ok");
			await new Promise((resolve) => setTimeout(resolve, 320));
			const recovered = await pool.render({
				width: 128,
				height: 128,
				view: {center: [8.54, 47.37], zoom: 14},
				layers: [{type: "xyz", url: template}],
			});
			expect(recovered.width).toBe(128);
			expect(pool.stats().breaker.state).toBe("closed");
		} finally {
			setMode("ok");
			await pool.close();
		}
	});
	it("rejects invalid options and requests without spawning or tripping the breaker", async () => {
		for (const options of [
			{maxQueue: Number.NaN},
			{timeoutMs: Number.NaN},
			{maxRssMb: Number.POSITIVE_INFINITY},
			{breakerThreshold: Number.NaN},
		]) {
			expect(() => createMapBitmapWorkerPool(options)).toThrow(
				/must be a finite number/,
			);
		}

		const template = `${tileOrigin}/tiles/{z}/{x}/{y}.png`;
		const pool = createMapBitmapWorkerPool({
			allowedTileOrigins: [tileOrigin],
			breakerThreshold: 1,
		});
		const view = {center: [8.54, 47.37] as [number, number], zoom: 14};
		const point = {
			type: "FeatureCollection" as const,
			features: [
				{
					type: "Feature",
					properties: {},
					geometry: {type: "Point", coordinates: [8.54, 47.37]},
				},
			],
		};
		const invalidRequests: unknown[] = [
			// A `{src}` colour would make OpenLayers load an image from disk.
			{
				width: 64,
				height: 64,
				view,
				layers: [
					{
						type: "vector",
						style: {fillColor: {src: "/etc/hosts"}},
						features: point,
					},
				],
			},
			{width: Number.NaN, height: 64, view, layers: []},
			{width: 5000, height: 64, view, layers: []},
			{width: 64, height: 64, view: {center: [8.54, 47.37]}, layers: []},
			{width: 64, height: 64, view, layers: {}},
			{
				width: 64,
				height: 64,
				view,
				layers: [
					{
						type: "xyz",
						url: `${tileOrigin}/{0-99999999}/{z}/{x}/{y}.png`,
					},
				],
			},
			{
				width: 64,
				height: 64,
				view,
				layers: [
					{type: "xyz", url: `${honeypotOrigin}/{z}/{x}/{y}.png`},
				],
			},
			{
				width: 64,
				height: 64,
				view,
				layers: [{type: "xyz", url: `${template}?token=1`}],
			},
			{
				width: 64,
				height: 64,
				view,
				layers: [
					{
						type: "vector",
						style: {strokeColor: "#dc2626"},
						features: {
							type: "FeatureCollection",
							features: [
								{
									type: "Feature",
									properties: {},
									geometry: {
										type: "Unknown",
										coordinates: [],
									},
								},
							],
						},
					},
				],
			},
			{
				width: 64,
				height: 64,
				view,
				layers: [
					{
						type: "xyz",
						url: `${tileOrigin}/{9007199254740991-9007199254740992}/{z}/{x}/{y}.png`,
					},
				],
			},
		];

		try {
			for (const request of invalidRequests) {
				await expect(
					pool.render(request as Parameters<typeof pool.render>[0]),
				).rejects.toMatchObject({
					name: "MapBitmapWorkerError",
					code: "invalid-request",
				});
			}
			const stats = pool.stats();
			expect(stats.invalidRequests).toBe(invalidRequests.length);
			expect(stats.spawned).toBe(0);
			expect(stats.breaker).toMatchObject({
				state: "closed",
				consecutiveFailures: 0,
			});
			expect(honeypotHits()).toBe(0);
		} finally {
			await pool.close();
		}
	});

	it("keeps RegExp flags on allowed path patterns", async () => {
		const template = `${tileOrigin}/tiles/{z}/{x}/{y}.png`;
		const pool = createMapBitmapWorkerPool({
			allowedTileOrigins: [tileOrigin],
			allowedTilePathPatterns: [/^\/TILES\/\d+\/\d+\/\d+\.PNG$/gi],
			timeoutMs: 6000,
		});
		try {
			const bitmap = await pool.render({
				width: 96,
				height: 96,
				view: {center: [8.54, 47.37], zoom: 14},
				layers: [{type: "xyz", url: template}],
			});
			expect(bitmap.width).toBe(96);
		} finally {
			await pool.close();
		}
	});

	it("renders a queued request as it was when render() was called", async () => {
		const pool = createMapBitmapWorkerPool({timeoutMs: 6000});
		try {
			const request = {
				width: 64,
				height: 48,
				view: {center: [8.54, 47.37] as [number, number], zoom: 14},
				layers: [],
			};
			const pending = pool.render(request);
			request.width = 32;
			request.height = 32;
			const bitmap = await pending;
			expect([bitmap.width, bitmap.height]).toEqual([64, 48]);
		} finally {
			await pool.close();
		}
	});

	it("shares one close() and rejects pending waitForReady() promptly", async () => {
		const pool = createMapBitmapWorkerPool({eagerStart: true});
		const ready = pool.waitForReady(10_000);
		const pids = pool.workerPids();
		const started = performance.now();
		const first = pool.close();
		const second = pool.close();
		expect(second).toBe(first);
		await expect(ready).rejects.toMatchObject({code: "closed"});
		await second;
		expect(performance.now() - started).toBeLessThan(2500);
		for (const pid of pids) {
			expect(isPidAlive(pid)).toBe(false);
		}
		await expect(pool.waitForReady()).rejects.toMatchObject({
			code: "closed",
		});
	});
	it("accepts only complete worker PNGs of the requested size", () => {
		const png = solidPng(4, 3, 10, 20, 30);
		expect(() => verifyPngDimensions(png, 4, 3)).not.toThrow();
		expect(() => verifyPngDimensions(png, 3, 4)).toThrow(/do not match/);
		expect(() => verifyPngDimensions(png.subarray(0, 24), 4, 3)).toThrow(
			/not a valid PNG/,
		);
		expect(() =>
			verifyPngDimensions(png.subarray(0, png.length - 1), 4, 3),
		).toThrow(/not a valid PNG/);
	});

	it("retires a worker after maxJobsPerWorker and serves subsequent jobs on a fresh worker", async () => {
		const pool = createMapBitmapWorkerPool({
			poolSize: 1,
			maxJobsPerWorker: 2,
			timeoutMs: 8000,
		});
		const request = {
			width: 64,
			height: 64,
			view: {center: [8.54, 47.37] as [number, number], zoom: 14},
			layers: [],
		};
		try {
			await pool.waitForReady();
			const [firstPid] = pool.workerPids();
			expect(firstPid).toBeGreaterThan(0);

			await pool.render(request);
			expect(pool.stats().completed).toBe(1);
			expect(pool.stats().retired).toBe(0);
			expect(pool.workerPids()).toEqual([firstPid]);

			await pool.render(request);
			expect(pool.stats().completed).toBe(2);
			expect(pool.stats().retired).toBe(1);

			await pool.waitForReady(8000);
			const [secondPid] = pool.workerPids();
			expect(secondPid).toBeGreaterThan(0);
			expect(secondPid).not.toBe(firstPid);

			const third = await pool.render(request);
			expect(third.width).toBe(64);
			expect(pool.stats().completed).toBe(3);
			expect(pool.stats().spawned).toBeGreaterThanOrEqual(2);
		} finally {
			await pool.close();
		}
	});

	it("rejects excess queued jobs with queue-full when maxQueue is exceeded", async () => {
		const tilePng = solidPng(256, 256, 120, 160, 200);
		let releaseGate!: () => void;
		const gate = new Promise<void>((resolve) => {
			releaseGate = resolve;
		});
		const pendingResponses = new Set<ServerResponse>();
		const gatedServer = createServer((_req, res) => {
			pendingResponses.add(res);
			res.on("close", () => pendingResponses.delete(res));
			void gate.then(() => {
				if (!res.writableEnded && !res.destroyed) {
					res.writeHead(200, {"content-type": "image/png"});
					res.end(tilePng);
				}
			});
		});
		await new Promise<void>((resolve) => {
			gatedServer.listen(0, "127.0.0.1", resolve);
		});
		const port = (gatedServer.address() as {port: number}).port;
		const gatedOrigin = `http://127.0.0.1:${port}`;
		const template = `${gatedOrigin}/tiles/{z}/{x}/{y}.png`;

		const pool = createMapBitmapWorkerPool({
			poolSize: 1,
			maxQueue: 2,
			allowedTileOrigins: [gatedOrigin],
			allowedTilePathPatterns: [tilePathPatternForTemplate(template)],
			timeoutMs: 8000,
		});
		const request = {
			width: 64,
			height: 64,
			view: {center: [8.54, 47.37] as [number, number], zoom: 14},
			layers: [{type: "xyz" as const, url: template}],
		};

		const pendingJobs: Promise<unknown>[] = [];
		try {
			await pool.waitForReady();
			// Job 1 occupies the sole worker; jobs 2 and 3 fill maxQueue=2.
			const job1 = pool.render(request);
			const job2 = pool.render(request);
			const job3 = pool.render(request);
			pendingJobs.push(job1, job2, job3);
			expect(pool.stats().queue).toBe(2);

			// Job 4 overflows maxQueue and must reject immediately with queue-full.
			const overflowError = await pool
				.render(request)
				.catch((error: unknown) => error);
			expect(overflowError).toBeInstanceOf(MapBitmapWorkerError);
			expect(overflowError).toMatchObject({code: "queue-full"});
			expect((overflowError as Error).message).toMatch(
				/queue full \(2\)/,
			);
			expect(pool.stats().breaker.state).toBe("closed");

			releaseGate();
			const results = await Promise.all([job1, job2, job3]);
			for (const bitmap of results) {
				expect(bitmap.width).toBe(64);
				expect(bitmap.height).toBe(64);
			}
			expect(pool.stats().completed).toBe(3);
		} finally {
			const settledJobs = Promise.allSettled(pendingJobs);
			releaseGate();
			for (const res of pendingResponses) {
				res.destroy();
			}
			await pool.close();
			await settledJobs;
			await new Promise<void>((resolve, reject) => {
				gatedServer.close((err) => (err ? reject(err) : resolve()));
			});
		}
	});

	it.runIf(process.platform === "linux")(
		"recycles a worker when maxRssMb is exceeded",
		async () => {
			const pool = createMapBitmapWorkerPool({
				poolSize: 1,
				maxRssMb: 176,
				breakerThreshold: 5,
				timeoutMs: 10_000,
			});

			try {
				await pool.waitForReady();
				const [firstPid] = pool.workerPids();
				expect(firstPid).toBeGreaterThan(0);

				// A 3072x3072 composed render allocates two ~36MB RGBA buffers on
				// top of the Node/OL/Skia baseline of up to ~150MB, pushing RSS
				// cleanly over 176MB. The small render below has to stay under it.
				let caught: unknown = null;
				try {
					await pool.render({
						width: 3072,
						height: 3072,
						background: "#ffffff",
						view: {center: [8.54, 47.37], zoom: 14},
						layers: [],
					});
				} catch (error) {
					caught = error;
				}

				const stats = pool.stats();
				if (caught !== null) {
					expect(caught).toMatchObject({
						name: "MapBitmapWorkerError",
						code: "memory",
					});
					expect(stats.memoryKills).toBeGreaterThanOrEqual(1);
				} else {
					expect(stats.retired).toBeGreaterThanOrEqual(1);
				}

				await pool.waitForReady(8000);
				const [secondPid] = pool.workerPids();
				expect(secondPid).toBeGreaterThan(0);
				expect(secondPid).not.toBe(firstPid);

				const small = await pool.render({
					width: 64,
					height: 64,
					view: {center: [8.54, 47.37], zoom: 14},
					layers: [],
				});
				expect(small.width).toBe(64);
			} finally {
				await pool.close();
			}
		},
	);

	it("executes concurrent renders across multiple workers when poolSize > 1", async () => {
		const tilePng = solidPng(256, 256, 100, 180, 220);
		const seenJobs = new Set<string>();
		let releaseBarrier!: () => void;
		const barrier = new Promise<void>((resolve) => {
			releaseBarrier = resolve;
		});
		const pendingResponses = new Set<ServerResponse>();
		const barrierServer = createServer((req, res) => {
			pendingResponses.add(res);
			res.on("close", () => pendingResponses.delete(res));
			const match = /^\/(job[12])\//.exec(req.url ?? "");
			if (match) {
				seenJobs.add(match[1] as string);
				if (seenJobs.has("job1") && seenJobs.has("job2")) {
					releaseBarrier();
				}
			}
			void barrier.then(() => {
				if (!res.writableEnded && !res.destroyed) {
					res.writeHead(200, {"content-type": "image/png"});
					res.end(tilePng);
				}
			});
		});
		await new Promise<void>((resolve) => {
			barrierServer.listen(0, "127.0.0.1", resolve);
		});
		const port = (barrierServer.address() as {port: number}).port;
		const barrierOrigin = `http://127.0.0.1:${port}`;
		const template1 = `${barrierOrigin}/job1/{z}/{x}/{y}.png`;
		const template2 = `${barrierOrigin}/job2/{z}/{x}/{y}.png`;

		const pool = createMapBitmapWorkerPool({
			poolSize: 2,
			allowedTileOrigins: [barrierOrigin],
			allowedTilePathPatterns: [
				tilePathPatternForTemplate(template1),
				tilePathPatternForTemplate(template2),
			],
			timeoutMs: 8000,
		});

		try {
			await pool.waitForReady(10_000);
			const pids = pool.workerPids();
			expect(pids).toHaveLength(2);
			expect(new Set(pids).size).toBe(2);
			expect(pool.stats().readyWorkers).toBe(2);

			// Both jobs must hit the server simultaneously for the barrier to release.
			const [first, second] = await Promise.all([
				pool.render({
					width: 64,
					height: 64,
					view: {center: [8.54, 47.37], zoom: 14},
					layers: [{type: "xyz", url: template1}],
				}),
				pool.render({
					width: 64,
					height: 64,
					view: {center: [8.54, 47.37], zoom: 14},
					layers: [{type: "xyz", url: template2}],
				}),
			]);

			expect(seenJobs).toEqual(new Set(["job1", "job2"]));
			expect(first.width).toBe(64);
			expect(second.width).toBe(64);
			expect(pool.stats().completed).toBe(2);
		} finally {
			releaseBarrier();
			for (const res of pendingResponses) {
				res.destroy();
			}
			await pool.close();
			await new Promise<void>((resolve, reject) => {
				barrierServer.close((err) => (err ? reject(err) : resolve()));
			});
		}
	});

	it("scales worker PNG dimensions by pixelRatio and enforces MAX_RENDER_DIMENSION on scaled output", async () => {
		const pool = createMapBitmapWorkerPool({timeoutMs: 8000});
		try {
			const scaled = await pool.render({
				width: 120,
				height: 80,
				pixelRatio: 2,
				background: "#e2e8f0",
				view: {center: [8.54, 47.37], zoom: 14},
				layers: [],
			});
			expect(scaled.width).toBe(240);
			expect(scaled.height).toBe(160);
			expect(scaled.buffer.subarray(0, 8).equals(PNG_MAGIC)).toBe(true);
			expect(scaled.buffer.readUInt32BE(16)).toBe(240);
			expect(scaled.buffer.readUInt32BE(20)).toBe(160);

			await expect(
				pool.render({
					width: 2049,
					height: 64,
					pixelRatio: 2,
					view: {center: [8.54, 47.37], zoom: 14},
					layers: [],
				}),
			).rejects.toMatchObject({
				name: "MapBitmapWorkerError",
				code: "invalid-request",
			});
		} finally {
			await pool.close();
		}
	});
});
