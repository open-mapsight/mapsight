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
	| "invalid-request"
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
	/**
	 * Per-worker RSS cap in MB, read from Linux `/proc/<pid>/status`. A worker
	 * over the cap during a render is killed; one over it after a render is
	 * retired. Default: `512`.
	 */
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
	invalidRequests: number;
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
	| {
			/** The worker's egress guard refused a request. */
			blocked?: boolean;
			id: number;
			/** The request could not be turned into a map (size, view, GeoJSON). */
			invalidRequest?: boolean;
			message: string;
			timedOut?: boolean;
			type: "error";
	  };

/** RegExp source and flags, as sent to workers. */
export type SerializedPattern = {flags: string; source: string};

/** Serialize path patterns for workers, dropping stateful `g`/`y` flags. */
export function serializePathPatterns(
	patterns: readonly RegExp[],
): SerializedPattern[] {
	return patterns.map((pattern) => {
		if (!(pattern instanceof RegExp)) {
			throw new Error(
				"@mapsight/ol-bitmap: allowedTilePathPatterns must be RegExp values",
			);
		}
		return {
			source: pattern.source,
			flags: pattern.flags.replace(/[gy]/g, ""),
		};
	});
}

/** Largest `width` or `height` a worker render may request, in pixels. */
export const MAX_RENDER_DIMENSION = 4096;

/** Compute physical PNG dimensions for a CSS viewport size and `pixelRatio`. */
export function scaledBitmapDimensions(
	width: number,
	height: number,
	pixelRatio = 1,
): {height: number; width: number} {
	return {
		width: Math.max(1, Math.round(width * pixelRatio)),
		height: Math.max(1, Math.round(height * pixelRatio)),
	};
}
const MAX_LAYERS = 16;
const MAX_URL_RANGE = 32;
const MAX_ZOOM = 30;
const COLOR_KEYS = [
	"fillColor",
	"haloColor",
	"pointFillColor",
	"pointStrokeColor",
	"strokeColor",
] as const;
const GEOMETRY_TYPES = new Set([
	"GeometryCollection",
	"LineString",
	"MultiLineString",
	"MultiPoint",
	"MultiPolygon",
	"Point",
	"Polygon",
]);
const SIZE_KEYS = [
	"haloWidth",
	"pointRadius",
	"pointStrokeWidth",
	"strokeWidth",
] as const;

function invalid(message: string): never {
	throw new MapBitmapWorkerError(
		"invalid-request",
		`@mapsight/ol-bitmap: invalid render request: ${message}`,
	);
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
	return typeof value === "number" && Number.isFinite(value);
}

function hasControlCharacter(value: string): boolean {
	for (let index = 0; index < value.length; index += 1) {
		const code = value.charCodeAt(index);
		if (code < 0x20 || code === 0x7f) {
			return true;
		}
	}
	return false;
}

function checkString(value: unknown, name: string, maxLength = 256): void {
	if (
		value !== undefined &&
		(typeof value !== "string" ||
			value.length > maxLength ||
			hasControlCharacter(value))
	) {
		invalid(`${name} must be a string of at most ${maxLength} characters`);
	}
}

/** Expand OpenLayers `{a-c}` / `{0-3}` URL ranges, rejecting large ones. */
function expandUrlTemplate(
	template: string,
	onInvalid: (message: string) => never = invalid,
): string[] {
	const chars = /\{([a-z])-([a-z])\}/.exec(template);
	if (chars) {
		const start = (chars[1] as string).charCodeAt(0);
		const stop = (chars[2] as string).charCodeAt(0);
		if (stop < start) {
			onInvalid(`empty URL range ${chars[0]}`);
		}
		return Array.from({length: stop - start + 1}, (_, index) =>
			template.replace(chars[0], String.fromCharCode(start + index)),
		);
	}
	const digits = /\{(\d+)-(\d+)\}/.exec(template);
	if (digits) {
		const start = Number(digits[1]);
		const stop = Number(digits[2]);
		if (
			(digits[1] as string).length > 9 ||
			(digits[2] as string).length > 9 ||
			stop < start ||
			stop - start + 1 > MAX_URL_RANGE
		) {
			onInvalid(
				`URL range ${digits[0]} must cover 1..${MAX_URL_RANGE} values`,
			);
		}
		return Array.from({length: stop - start + 1}, (_, index) =>
			template.replace(digits[0], String(start + index)),
		);
	}
	return [template];
}

function checkXyzLayer(
	layer: Record<string, unknown>,
	index: number,
	allowedOrigins: readonly string[],
): void {
	const {url, maxZoom} = layer;
	if (typeof url !== "string" || url.length > 2048) {
		invalid(`layers[${index}].url must be a string`);
	}
	if (
		maxZoom !== undefined &&
		(!Number.isInteger(maxZoom) ||
			(maxZoom as number) < 0 ||
			(maxZoom as number) > MAX_ZOOM)
	) {
		invalid(`layers[${index}].maxZoom must be an integer 0..${MAX_ZOOM}`);
	}
	for (const expanded of expandUrlTemplate(url)) {
		let parsed: URL;
		try {
			parsed = new URL(expanded.replaceAll(/\{(?:[xyz]|-y)\}/g, "0"));
		} catch {
			invalid(`layers[${index}].url is not a valid URL`);
		}
		if (
			(parsed.protocol !== "http:" && parsed.protocol !== "https:") ||
			parsed.username !== "" ||
			parsed.password !== "" ||
			parsed.href.includes("?") ||
			parsed.href.includes("#") ||
			parsed.hostname.includes("{") ||
			parsed.hostname.includes("}")
		) {
			invalid(
				`layers[${index}].url must be http(s) without credentials, query, or fragment`,
			);
		}
		if (!allowedOrigins.includes(parsed.origin)) {
			invalid(
				`layers[${index}].url origin ${parsed.origin} is not in allowedTileOrigins`,
			);
		}
	}
}

function checkVectorLayer(layer: Record<string, unknown>, index: number): void {
	const {features, style} = layer;
	if (
		!isRecord(features) ||
		features.type !== "FeatureCollection" ||
		!Array.isArray(features.features)
	) {
		invalid(
			`layers[${index}].features must be a GeoJSON FeatureCollection`,
		);
	}
	features.features.forEach((feature: unknown, featureIndex) => {
		const geometry = isRecord(feature) ? feature.geometry : undefined;
		const valid =
			isRecord(feature) &&
			feature.type === "Feature" &&
			(geometry === null ||
				(isRecord(geometry) &&
					typeof geometry.type === "string" &&
					GEOMETRY_TYPES.has(geometry.type) &&
					(geometry.type === "GeometryCollection"
						? Array.isArray(geometry.geometries)
						: Array.isArray(geometry.coordinates))));
		if (!valid) {
			invalid(
				`layers[${index}].features.features[${featureIndex}] must be a GeoJSON Feature`,
			);
		}
	});
	if (!isRecord(style)) {
		invalid(`layers[${index}].style must be an object`);
	}
	for (const key of COLOR_KEYS) {
		checkString(style[key], `layers[${index}].style.${key}`, 128);
	}
	for (const key of SIZE_KEYS) {
		const value = style[key];
		if (
			value !== undefined &&
			(!isFiniteNumber(value) || value < 0 || value > 256)
		) {
			invalid(`layers[${index}].style.${key} must be a number 0..256`);
		}
	}
	const {lineDash} = style;
	if (
		lineDash !== undefined &&
		(!Array.isArray(lineDash) ||
			lineDash.length > 16 ||
			!lineDash.every(
				(value) => isFiniteNumber(value) && value >= 0 && value <= 1024,
			))
	) {
		invalid(`layers[${index}].style.lineDash must be up to 16 numbers`);
	}
}

/**
 * Check a worker render request before it is queued. Requests are plain data
 * crossing a process boundary, so their shape is enforced at runtime rather
 * than trusted from the TypeScript types.
 */
export function validateWorkerRenderRequest(
	request: unknown,
	allowedOrigins: readonly string[],
): asserts request is WorkerRenderRequest {
	if (!isRecord(request)) {
		invalid("request must be an object");
	}
	const {width, height, pixelRatio, timeoutMs, view, layers} = request;
	for (const [name, value] of [
		["width", width],
		["height", height],
	] as const) {
		if (
			!Number.isInteger(value) ||
			(value as number) < 1 ||
			(value as number) > MAX_RENDER_DIMENSION
		) {
			invalid(`${name} must be an integer 1..${MAX_RENDER_DIMENSION}`);
		}
	}
	if (
		pixelRatio !== undefined &&
		(!isFiniteNumber(pixelRatio) || pixelRatio <= 0 || pixelRatio > 4)
	) {
		invalid("pixelRatio must be a number greater than 0 and at most 4");
	}
	const scaled = scaledBitmapDimensions(
		width as number,
		height as number,
		pixelRatio,
	);
	if (
		scaled.width > MAX_RENDER_DIMENSION ||
		scaled.height > MAX_RENDER_DIMENSION
	) {
		invalid(
			`scaled dimensions ${scaled.width}×${scaled.height} must not exceed ${MAX_RENDER_DIMENSION}px`,
		);
	}
	if (
		timeoutMs !== undefined &&
		(!isFiniteNumber(timeoutMs) || timeoutMs <= 0)
	) {
		invalid("timeoutMs must be a positive number");
	}
	if (
		request.failOnTileError !== undefined &&
		typeof request.failOnTileError !== "boolean"
	) {
		invalid("failOnTileError must be a boolean");
	}
	checkString(request.background, "background", 128);
	checkString(request.userAgent, "userAgent", 512);

	if (!isRecord(view)) {
		invalid("view must be an object");
	}
	const {center, zoom, resolution, projection} = view;
	if (
		!Array.isArray(center) ||
		center.length !== 2 ||
		!center.every(isFiniteNumber)
	) {
		invalid("view.center must be two finite numbers");
	}
	if (
		projection !== undefined &&
		projection !== "EPSG:4326" &&
		projection !== "EPSG:3857"
	) {
		invalid('view.projection must be "EPSG:4326" or "EPSG:3857"');
	}
	if (zoom === undefined && resolution === undefined) {
		invalid("view.zoom or view.resolution is required");
	}
	if (
		zoom !== undefined &&
		(!isFiniteNumber(zoom) || zoom < 0 || zoom > MAX_ZOOM)
	) {
		invalid(`view.zoom must be a number 0..${MAX_ZOOM}`);
	}
	if (
		resolution !== undefined &&
		(!isFiniteNumber(resolution) || resolution <= 0)
	) {
		invalid("view.resolution must be a positive number");
	}

	if (!Array.isArray(layers) || layers.length > MAX_LAYERS) {
		invalid(`layers must be an array of at most ${MAX_LAYERS} layers`);
	}
	layers.forEach((layer: unknown, index) => {
		if (!isRecord(layer)) {
			invalid(`layers[${index}] must be an object`);
		}
		if (layer.type === "xyz") {
			checkXyzLayer(layer, index, allowedOrigins);
		} else if (layer.type === "vector") {
			checkVectorLayer(layer, index);
		} else {
			invalid(`layers[${index}].type must be "xyz" or "vector"`);
		}
	});
}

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

function uniquePlaceholder(source: string, tag: string): string {
	let token = `__OL_${tag}__`;
	while (source.includes(token)) {
		token = `_${token}_`;
	}
	return token;
}

/**
 * Build a strict pathname `RegExp` matching one XYZ/TMS URL template (`{z}`,
 * `{x}`, `{y}` or `{-y}`, with optional `{a-c}` / `{0-3}` subdomain or URL
 * ranges). It accepts zoom 0..30, the same range as request validation, and
 * tile coordinates up to 10 digits (2^30 tiles per axis at zoom 30).
 */
export function tilePathPatternForTemplate(template: string): RegExp {
	const value = template.trim();
	for (const token of ["{z}", "{x}"]) {
		if (!value.includes(token)) {
			throw new Error(
				`@mapsight/ol-bitmap: tile template must include ${token}`,
			);
		}
	}
	if (!value.includes("{y}") && !value.includes("{-y}")) {
		throw new Error(
			"@mapsight/ol-bitmap: tile template must include {y} or {-y}",
		);
	}
	const expandedUrls = expandUrlTemplate(value, (message) => {
		throw new Error(
			`@mapsight/ol-bitmap: invalid tile template: ${message}`,
		);
	});
	const zToken = uniquePlaceholder(value, "Z");
	const xToken = uniquePlaceholder(value, "X");
	const yToken = uniquePlaceholder(value, "Y");
	const pathPatterns: string[] = [];
	for (const expanded of expandedUrls) {
		const encoded = expanded
			.replaceAll("{z}", zToken)
			.replaceAll("{x}", xToken)
			.replaceAll("{-y}", yToken)
			.replaceAll("{y}", yToken);
		let url: URL;
		try {
			url = new URL(encoded);
		} catch {
			throw new Error(
				"@mapsight/ol-bitmap: tile template is not a valid URL",
			);
		}
		if (
			(url.protocol !== "http:" && url.protocol !== "https:") ||
			url.username !== "" ||
			url.password !== "" ||
			url.href.includes("?") ||
			url.href.includes("#")
		) {
			throw new Error(
				"@mapsight/ol-bitmap: tile template must be http(s) without credentials, query, or fragment",
			);
		}
		const lowerHost = url.hostname.toLowerCase();
		if (lowerHost.includes("{") || lowerHost.includes("}")) {
			throw new Error(
				"@mapsight/ol-bitmap: tile template hostname contains an unsupported placeholder",
			);
		}
		if (
			lowerHost.includes(zToken.toLowerCase()) ||
			lowerHost.includes(xToken.toLowerCase()) ||
			lowerHost.includes(yToken.toLowerCase())
		) {
			throw new Error(
				"@mapsight/ol-bitmap: tile template coordinate placeholders must be in the path",
			);
		}
		if (
			!url.pathname.includes(zToken) ||
			!url.pathname.includes(xToken) ||
			!url.pathname.includes(yToken)
		) {
			throw new Error(
				"@mapsight/ol-bitmap: tile template path must include {z}, {x}, and {y} or {-y}",
			);
		}
		const escaped = url.pathname.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
		const pattern = escaped
			.replaceAll(zToken, "(?:[0-9]|[12][0-9]|30)")
			.replaceAll(xToken, "\\d{1,10}")
			.replaceAll(yToken, "\\d{1,10}");
		if (!pathPatterns.includes(pattern)) {
			pathPatterns.push(pattern);
		}
	}
	const combined =
		pathPatterns.length === 1
			? (pathPatterns[0] as string)
			: `(?:${pathPatterns.join("|")})`;
	return new RegExp(`^${combined}$`);
}

const PNG_IEND = Buffer.from([
	0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
]);

/**
 * Verify a worker buffer is a complete PNG (signature, 13-byte IHDR, IEND
 * trailer) matching the requested width × height.
 */
export function verifyPngDimensions(
	buffer: Buffer,
	expectedWidth: number,
	expectedHeight: number,
): void {
	if (
		buffer.length < PNG_SIGNATURE.length + 25 + PNG_IEND.length ||
		!buffer.subarray(0, 8).equals(PNG_SIGNATURE) ||
		buffer.readUInt32BE(8) !== 13 ||
		buffer.toString("ascii", 12, 16) !== "IHDR" ||
		!buffer.subarray(buffer.length - PNG_IEND.length).equals(PNG_IEND)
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
