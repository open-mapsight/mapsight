/**
 * Serializable IPC protocol and validation helpers shared between the parent
 * worker pool (`worker-pool.ts`) and isolated child workers (`worker-entry.ts`).
 *
 * Intentionally imports neither `ol` nor `@napi-rs/canvas` so callers of
 * `@mapsight/ol-bitmap/worker` keep native code out of the HTTP process.
 */
import type {GeoJsonFeatureCollection, MapBitmap, ViewSpec} from "./types.ts";

export type WorkerVectorStyle = {
	fillColor?: string;
	haloColor?: string;
	haloWidth?: number;
	lineDash?: number[];
	pointFillColor?: string;
	pointRadius?: number;
	pointStrokeColor?: string;
	pointStrokeWidth?: number;
	strokeColor?: string;
	strokeWidth?: number;
};

export type WorkerXyzLayerSpec = {
	maxZoom?: number;
	type: "xyz";
	url: string;
};

export type WorkerVectorLayerSpec = {
	features: GeoJsonFeatureCollection;
	style: WorkerVectorStyle;
	type: "vector";
};

export type WorkerLayerSpec = WorkerVectorLayerSpec | WorkerXyzLayerSpec;

export type WorkerRenderRequest = {
	background?: string;
	/** Reject when any XYZ tile errors or zero tiles load. Defaults to `true`. */
	failOnTileError?: boolean;
	height: number;
	layers: WorkerLayerSpec[];
	pixelRatio?: number;
	timeoutMs?: number;
	userAgent?: string;
	view: ViewSpec;
	width: number;
};

export type MapBitmapWorkerErrorCode =
	| "breaker-open"
	| "closed"
	| "crash"
	| "invalid-output"
	| "memory"
	| "queue-full"
	| "render-error"
	| "timeout";

export class MapBitmapWorkerError extends Error {
	readonly code: MapBitmapWorkerErrorCode;

	constructor(code: MapBitmapWorkerErrorCode, message: string) {
		super(message);
		this.name = "MapBitmapWorkerError";
		this.code = code;
	}
}

export type MapBitmapWorkerPoolOptions = {
	/** Exact `http(s)://host[:port]` origins workers may connect to. Default: `[]` (no network). */
	allowedTileOrigins?: readonly string[];
	/** Optional pathname regexes permitted on allowlisted tile origins. */
	allowedTilePathPatterns?: readonly RegExp[];
	/** Cooldown before half-open probe after the circuit breaker opens. Default: `5000`. */
	breakerCooldownMs?: number;
	/** Consecutive worker failures before opening the breaker. Default: `5`. */
	breakerThreshold?: number;
	/** Spawn workers immediately instead of on first `render()`. Default: `false`. */
	eagerStart?: boolean;
	/** V8 `--max-old-space-size` cap per worker in MB. Default: `256`. */
	maxHeapMb?: number;
	/** Retire and respawn a worker after this many completed jobs. Default: `500`. */
	maxJobsPerWorker?: number;
	/** Max pending jobs before fast-failing with `queue-full`. Default: `8`. */
	maxQueue?: number;
	/** Parent-side Linux `/proc/<pid>/statm` RSS kill cap in MB. Default: `512`. */
	maxRssMb?: number;
	/** Number of isolated worker processes (1..8). Default: `1`. */
	poolSize?: number;
	/** Startup timeout waiting for a worker ready handshake in ms. Default: `10000`. */
	startupTimeoutMs?: number;
	/** Default per-job wall-clock deadline in ms. Default: `4000`. */
	timeoutMs?: number;
	/** Default User-Agent for XYZ tile fetches. */
	userAgent?: string;
};

export type MapBitmapWorkerPoolStats = {
	breaker: {
		consecutiveFailures: number;
		opens: number;
		state: "closed" | "half-open" | "open";
	};
	completed: number;
	crashes: number;
	memoryKills: number;
	queue: number;
	readyWorkers: number;
	renderErrors: number;
	retired: number;
	spawned: number;
	timeouts: number;
};

export type MapBitmapWorkerPool = {
	close: () => Promise<void>;
	render: (request: WorkerRenderRequest) => Promise<MapBitmap>;
	stats: () => MapBitmapWorkerPoolStats;
	waitForReady: (timeoutMs?: number) => Promise<void>;
	workerPids: () => number[];
};

export type WorkerInboundMessage =
	| {id: number; request: WorkerRenderRequest; type: "render"}
	| {type: "shutdown"};

export type WorkerOutboundMessage =
	| {bootMs: number; pid: number; type: "ready"}
	| {
			buffer: Uint8Array;
			elapsedMs: number;
			height: number;
			id: number;
			type: "result";
			width: number;
	  }
	| {id: number; message: string; timedOut?: boolean; type: "error"};

const PNG_SIGNATURE = Buffer.from([
	0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);

/** Validate bare `http(s)://host[:port]` origin strings (no path, query, or credentials). */
export function normalizeOriginList(origins: readonly string[]): string[] {
	const out: string[] = [];
	for (const raw of origins) {
		const entry = raw.trim();
		if (entry === "") {
			continue;
		}
		let url: URL;
		try {
			url = new URL(entry);
		} catch {
			throw new Error(`@mapsight/ol-bitmap: invalid origin "${entry}"`);
		}
		if (
			(url.protocol !== "http:" && url.protocol !== "https:") ||
			url.username !== "" ||
			url.password !== "" ||
			url.pathname !== "/" ||
			url.search !== "" ||
			url.hash !== ""
		) {
			throw new Error(
				`@mapsight/ol-bitmap: origin must be bare http(s)://host[:port] (got "${entry}")`,
			);
		}
		if (!out.includes(url.origin)) {
			out.push(url.origin);
		}
	}
	return out;
}

/** Build a strict pathname `RegExp` matching one XYZ URL template (`{z}`, `{x}`, `{y}`). */
export function tilePathPatternForTemplate(template: string): RegExp {
	const value = template.trim();
	for (const token of ["{z}", "{x}", "{y}"]) {
		if (!value.includes(token)) {
			throw new Error(
				`@mapsight/ol-bitmap: tile template must include ${token}`,
			);
		}
	}
	const encoded = value
		.replaceAll("{z}", "__Z__")
		.replaceAll("{x}", "__X__")
		.replaceAll("{y}", "__Y__");
	const url = new URL(encoded);
	if (
		(url.protocol !== "http:" && url.protocol !== "https:") ||
		url.username !== "" ||
		url.password !== "" ||
		url.search !== "" ||
		url.hash !== ""
	) {
		throw new Error(
			`@mapsight/ol-bitmap: tile template must be http(s) without credentials, query, or fragment`,
		);
	}
	const escaped = url.pathname.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
	const pattern = escaped
		.replaceAll("__Z__", "(?:[0-9]|1[0-9]|2[0-2])")
		.replaceAll("__X__", "\\d{1,7}")
		.replaceAll("__Y__", "\\d{1,7}");
	return new RegExp(`^${pattern}$`);
}

/** Verify a worker buffer is a valid PNG matching the requested width × height. */
export function verifyPngDimensions(
	buffer: Buffer,
	expectedWidth: number,
	expectedHeight: number,
): void {
	if (
		buffer.length < 24 ||
		!buffer.subarray(0, 8).equals(PNG_SIGNATURE) ||
		buffer.toString("ascii", 12, 16) !== "IHDR"
	) {
		throw new Error("output is not a valid PNG");
	}
	const width = buffer.readUInt32BE(16);
	const height = buffer.readUInt32BE(20);
	if (width !== expectedWidth || height !== expectedHeight) {
		throw new Error(
			`PNG dimensions ${width}×${height} do not match expected ${expectedWidth}×${expectedHeight}`,
		);
	}
}
