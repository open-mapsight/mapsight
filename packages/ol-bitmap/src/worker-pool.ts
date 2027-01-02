/**
 * Crash-isolated subprocess pool for `@mapsight/ol-bitmap`.
 *
 * Keeps `@napi-rs/canvas` and OpenLayers completely out of the calling process.
 * Each worker runs with a V8 heap cap, optional Linux RSS watchdog, hard
 * `SIGKILL` job deadlines, strict origin/path egress confinement, and an
 * automatic circuit breaker.
 */
import {type ChildProcess, spawn} from "node:child_process";
import {EventEmitter} from "node:events";
import {readFileSync} from "node:fs";
import {fileURLToPath} from "node:url";

import type {MapBitmap} from "./types.ts";
import {
	MapBitmapWorkerError,
	type MapBitmapWorkerPool,
	type MapBitmapWorkerPoolOptions,
	type MapBitmapWorkerPoolStats,
	type WorkerRenderRequest,
	normalizeOriginList,
	scaledBitmapDimensions,
	serializePathPatterns,
	validateWorkerRenderRequest,
	verifyPngDimensions,
} from "./worker-protocol.ts";

const WORKER_EXT = import.meta.url.endsWith(".ts") ? ".ts" : ".js";
const WORKER_SCRIPT = fileURLToPath(
	new URL(`./worker-entry${WORKER_EXT}`, import.meta.url),
);
const SOFT_MARGIN_MS = 150;

type Job = {
	deadline: number;
	id: number;
	reject: (error: MapBitmapWorkerError) => void;
	request: WorkerRenderRequest;
	resolve: (result: MapBitmap) => void;
	timer: NodeJS.Timeout | null;
};

type WorkerState = "busy" | "dead" | "ready" | "starting";

type WorkerHandle = {
	child: ChildProcess;
	exited: Promise<void>;
	job: Job | null;
	jobs: number;
	killReason: string | null;
	pid: number;
	readyAt: number | null;
	rssTimer: NodeJS.Timeout | null;
	startupTimer: NodeJS.Timeout | null;
	state: WorkerState;
	stderrTail: string;
};

/** Resident set size from `/proc/<pid>/status`, independent of page size. */
function readRssBytes(pid: number): number | null {
	if (pid <= 0) {
		return null;
	}
	try {
		const status = readFileSync(`/proc/${pid}/status`, "latin1");
		const match = /^VmRSS:\s+(\d+)\s+kB$/m.exec(status);
		return match ? Number(match[1]) * 1024 : null;
	} catch {
		return null;
	}
}

function numberOption(
	name: string,
	value: number | undefined,
	fallback: number,
	min: number,
): number {
	if (value === undefined) {
		return fallback;
	}
	if (typeof value !== "number" || !Number.isFinite(value)) {
		throw new Error(`@mapsight/ol-bitmap: ${name} must be a finite number`);
	}
	return Math.max(min, Math.round(value));
}

class Breaker {
	#consecutiveFailures = 0;
	#openedAt = 0;
	#opens = 0;
	#probeInFlight = false;
	#state: "closed" | "half-open" | "open" = "closed";
	readonly #cooldownMs: number;
	readonly #threshold: number;

	constructor(threshold: number, cooldownMs: number) {
		this.#threshold = threshold;
		this.#cooldownMs = cooldownMs;
	}

	tryAcquire(): boolean {
		if (this.#state === "closed") {
			return true;
		}
		if (this.#state === "open") {
			if (performance.now() - this.#openedAt < this.#cooldownMs) {
				return false;
			}
			this.#state = "half-open";
			this.#probeInFlight = true;
			return true;
		}
		if (this.#probeInFlight) {
			return false;
		}
		this.#probeInFlight = true;
		return true;
	}

	success(): void {
		this.#consecutiveFailures = 0;
		this.#probeInFlight = false;
		this.#state = "closed";
	}

	failure(): void {
		this.#probeInFlight = false;
		this.#consecutiveFailures += 1;
		if (
			this.#state === "half-open" ||
			this.#consecutiveFailures >= this.#threshold
		) {
			this.#state = "open";
			this.#openedAt = performance.now();
			this.#opens += 1;
		}
	}

	release(): void {
		if (this.#state === "half-open") {
			this.#probeInFlight = false;
		}
	}

	snapshot() {
		return {
			state: this.#state,
			consecutiveFailures: this.#consecutiveFailures,
			opens: this.#opens,
		};
	}
}

export function createMapBitmapWorkerPool(
	options: MapBitmapWorkerPoolOptions = {},
): MapBitmapWorkerPool {
	const poolSize = options.poolSize ?? 1;
	if (!Number.isInteger(poolSize) || poolSize < 1 || poolSize > 8) {
		throw new Error(
			"@mapsight/ol-bitmap: poolSize must be an integer 1..8",
		);
	}
	const defaultTimeoutMs = numberOption(
		"timeoutMs",
		options.timeoutMs,
		4000,
		250,
	);
	const maxHeapMb = numberOption("maxHeapMb", options.maxHeapMb, 256, 64);
	const maxRssMb = numberOption("maxRssMb", options.maxRssMb, 512, 128);
	const rssLimitBytes = maxRssMb * 1048576;
	const maxJobsPerWorker = numberOption(
		"maxJobsPerWorker",
		options.maxJobsPerWorker,
		500,
		1,
	);
	const startupTimeoutMs = numberOption(
		"startupTimeoutMs",
		options.startupTimeoutMs,
		10_000,
		1000,
	);
	const maxQueue = numberOption("maxQueue", options.maxQueue, 8, 1);
	const breakerThreshold = numberOption(
		"breakerThreshold",
		options.breakerThreshold,
		5,
		1,
	);
	const breakerCooldownMs = numberOption(
		"breakerCooldownMs",
		options.breakerCooldownMs,
		5000,
		100,
	);
	const allowedOrigins = normalizeOriginList(
		options.allowedTileOrigins ?? [],
	);
	const allowedPathPatterns = serializePathPatterns(
		options.allowedTilePathPatterns ?? [],
	);
	const defaultUserAgent = options.userAgent;

	const events = new EventEmitter();
	const workers = new Set<WorkerHandle>();
	const queue: Job[] = [];
	const breaker = new Breaker(breakerThreshold, breakerCooldownMs);

	let started = false;
	let closing = false;
	let closePromise: Promise<void> | null = null;
	let jobSeq = 0;
	let startupBackoffMs = 0;
	let respawnTimer: NodeJS.Timeout | null = null;

	const counters = {
		completed: 0,
		crashes: 0,
		invalidRequests: 0,
		memoryKills: 0,
		renderErrors: 0,
		retired: 0,
		spawned: 0,
		timeouts: 0,
	};

	const onProcessExit = (): void => {
		for (const worker of workers) {
			try {
				worker.child.kill("SIGKILL");
			} catch {
				// already gone
			}
		}
	};
	process.once("exit", onProcessExit);

	function readyCount(): number {
		let count = 0;
		for (const worker of workers) {
			if (worker.state === "ready" || worker.state === "busy") {
				count += 1;
			}
		}
		return count;
	}

	function finishJob(handle: WorkerHandle): void {
		if (handle.job?.timer) {
			clearTimeout(handle.job.timer);
			handle.job.timer = null;
		}
		if (handle.rssTimer) {
			clearInterval(handle.rssTimer);
			handle.rssTimer = null;
		}
		handle.job = null;
	}

	function killWorker(handle: WorkerHandle, reason: string): void {
		if (handle.state === "dead") {
			return;
		}
		handle.state = "dead";
		handle.killReason = reason;
		if (handle.startupTimer) {
			clearTimeout(handle.startupTimer);
			handle.startupTimer = null;
		}
		try {
			handle.child.kill("SIGKILL");
		} catch {
			// already gone
		}
	}

	function spawnWorker(): void {
		if (closing) {
			return;
		}
		const useOpensslCa =
			process.execArgv.includes("--use-openssl-ca") ||
			(process.env.NODE_OPTIONS ?? "")
				.split(/\s+/)
				.includes("--use-openssl-ca");
		const nodeArgs = [
			`--max-old-space-size=${maxHeapMb}`,
			"--max-semi-space-size=16",
			"--disable-warning=ExperimentalWarning",
			...(useOpensslCa ? ["--use-openssl-ca"] : []),
			WORKER_SCRIPT,
		];
		const env: NodeJS.ProcessEnv = {
			PATH: process.env.PATH ?? "/usr/bin:/bin",
			HOME: process.env.HOME ?? "/tmp",
			TMPDIR: process.env.TMPDIR ?? "/tmp",
			LANG: "C.UTF-8",
			OL_BITMAP_ALLOWED_ORIGINS: allowedOrigins.join(","),
			OL_BITMAP_ALLOWED_PATH_PATTERNS:
				JSON.stringify(allowedPathPatterns),
			...(process.env.SSL_CERT_FILE
				? {SSL_CERT_FILE: process.env.SSL_CERT_FILE}
				: {}),
			...(process.env.SSL_CERT_DIR
				? {SSL_CERT_DIR: process.env.SSL_CERT_DIR}
				: {}),
			...(process.env.NODE_EXTRA_CA_CERTS
				? {NODE_EXTRA_CA_CERTS: process.env.NODE_EXTRA_CA_CERTS}
				: {}),
		};
		const child = spawn(process.execPath, nodeArgs, {
			stdio: ["ignore", "pipe", "pipe", "ipc"],
			serialization: "advanced",
			env,
			detached: false,
		});

		let resolveExit: () => void = () => {};
		const handle: WorkerHandle = {
			child,
			pid: child.pid ?? -1,
			state: "starting",
			jobs: 0,
			readyAt: null,
			job: null,
			killReason: null,
			startupTimer: null,
			rssTimer: null,
			stderrTail: "",
			exited: new Promise<void>((resolve) => {
				resolveExit = resolve;
			}),
		};
		workers.add(handle);
		counters.spawned += 1;

		child.stdout?.on("data", () => {});
		child.stderr?.on("data", (chunk: Buffer) => {
			handle.stderrTail = (
				handle.stderrTail + chunk.toString("utf8")
			).slice(-1500);
		});
		child.on("message", (message: unknown) => onMessage(handle, message));
		// Spawn failures and IPC errors arrive as asynchronous `error` events;
		// without a listener they would crash the host process.
		child.on("error", (error) => {
			handle.stderrTail = `${handle.stderrTail}\n${error.message}`.slice(
				-1500,
			);
			killWorker(handle, "child-error");
		});
		// `close` follows `exit`, and also follows `error` when spawning failed
		// and `exit` never fires.
		child.on("close", (code, signal) => {
			resolveExit();
			onExit(handle, code, signal);
		});
		handle.startupTimer = setTimeout(() => {
			if (handle.state === "starting") {
				killWorker(handle, "startup-timeout");
			}
		}, startupTimeoutMs);
		handle.startupTimer.unref();
	}

	function fillWorkers(): void {
		let live = 0;
		for (const worker of workers) {
			if (worker.state !== "dead") {
				live += 1;
			}
		}
		for (let i = live; i < poolSize; i += 1) {
			spawnWorker();
		}
	}

	function ensureStarted(): void {
		if (!started && !closing) {
			started = true;
			fillWorkers();
		}
	}

	function assign(handle: WorkerHandle, job: Job, remaining: number): void {
		handle.state = "busy";
		handle.job = job;
		job.timer = setTimeout(() => {
			if (handle.job !== job) {
				return;
			}
			finishJob(handle);
			counters.timeouts += 1;
			breaker.failure();
			job.reject(
				new MapBitmapWorkerError(
					"timeout",
					`@mapsight/ol-bitmap: worker ${handle.pid} exceeded deadline`,
				),
			);
			killWorker(handle, "deadline");
		}, remaining);

		handle.rssTimer = setInterval(() => {
			const rss = readRssBytes(handle.pid);
			if (rss !== null && rss > rssLimitBytes && handle.job === job) {
				finishJob(handle);
				counters.memoryKills += 1;
				breaker.failure();
				job.reject(
					new MapBitmapWorkerError(
						"memory",
						`@mapsight/ol-bitmap: worker RSS ${Math.round(rss / 1048576)}MB > ${maxRssMb}MB`,
					),
				);
				killWorker(handle, "rss");
			}
		}, 50);
		handle.rssTimer.unref();

		const softBudget = Math.max(50, Math.round(remaining - SOFT_MARGIN_MS));
		const request: WorkerRenderRequest = {
			...job.request,
			timeoutMs: softBudget,
			userAgent: job.request.userAgent ?? defaultUserAgent,
		};
		const onSendError = (error: Error): void => {
			if (handle.job !== job) {
				return;
			}
			finishJob(handle);
			counters.crashes += 1;
			breaker.failure();
			job.reject(
				new MapBitmapWorkerError(
					"crash",
					`@mapsight/ol-bitmap: IPC send failed: ${error.message}`,
				),
			);
			killWorker(handle, "ipc-send-failed");
		};
		try {
			handle.child.send(
				{type: "render", id: job.id, request},
				(error) => {
					if (error) {
						onSendError(error);
					}
				},
			);
		} catch (error) {
			onSendError(error as Error);
		}
	}

	function dispatch(): void {
		while (queue.length > 0) {
			let idle: WorkerHandle | null = null;
			for (const worker of workers) {
				if (worker.state === "ready") {
					idle = worker;
					break;
				}
			}
			if (idle === null) {
				return;
			}
			const job = queue.shift() as Job;
			if (job.timer) {
				clearTimeout(job.timer);
				job.timer = null;
			}
			const remaining = job.deadline - performance.now();
			if (remaining <= 0) {
				counters.timeouts += 1;
				breaker.release();
				job.reject(
					new MapBitmapWorkerError(
						"timeout",
						"@mapsight/ol-bitmap: deadline passed while queued",
					),
				);
				continue;
			}
			assign(idle, job, remaining);
		}
	}

	/** Reject the worker's active job and kill it for breaking the protocol. */
	function protocolViolation(handle: WorkerHandle, detail: string): void {
		const job = handle.job;
		finishJob(handle);
		if (job) {
			breaker.failure();
			job.reject(
				new MapBitmapWorkerError(
					"invalid-output",
					`@mapsight/ol-bitmap: worker ${handle.pid} ${detail}`,
				),
			);
		}
		killWorker(handle, "protocol");
	}

	function onMessage(handle: WorkerHandle, raw: unknown): void {
		if (handle.state === "dead") {
			return;
		}
		if (typeof raw !== "object" || raw === null) {
			protocolViolation(handle, "sent a malformed message");
			return;
		}
		const message = raw as {
			blocked?: unknown;
			buffer?: unknown;
			elapsedMs?: unknown;
			id?: unknown;
			invalidRequest?: unknown;
			message?: unknown;
			timedOut?: unknown;
			type?: unknown;
		};
		if (message.type === "ready") {
			if (handle.state !== "starting") {
				protocolViolation(handle, "sent an unexpected ready message");
				return;
			}
			if (handle.startupTimer) {
				clearTimeout(handle.startupTimer);
				handle.startupTimer = null;
			}
			handle.state = "ready";
			handle.readyAt = performance.now();
			startupBackoffMs = 0;
			events.emit("ready");
			dispatch();
			return;
		}
		if (message.type !== "result" && message.type !== "error") {
			protocolViolation(handle, "sent an unknown message type");
			return;
		}
		if (typeof message.id !== "number") {
			protocolViolation(handle, "sent a reply without a job id");
			return;
		}
		const job = handle.job;
		if (!job || message.id !== job.id) {
			// Stale reply for a job that already settled (deadline, close).
			return;
		}
		if (message.type === "result") {
			const expected = scaledBitmapDimensions(
				job.request.width,
				job.request.height,
				job.request.pixelRatio,
			);
			let buffer: Buffer;
			try {
				if (!(message.buffer instanceof Uint8Array)) {
					throw new Error("result carries no PNG data");
				}
				buffer = Buffer.from(message.buffer);
				verifyPngDimensions(buffer, expected.width, expected.height);
			} catch (error) {
				protocolViolation(
					handle,
					`returned ${(error as Error).message}`,
				);
				return;
			}
			finishJob(handle);
			counters.completed += 1;
			breaker.success();
			job.resolve({
				buffer,
				width: expected.width,
				height: expected.height,
				elapsedMs:
					typeof message.elapsedMs === "number" &&
					Number.isFinite(message.elapsedMs)
						? message.elapsedMs
						: 0,
				mimeType: "image/png",
			});
		} else {
			finishJob(handle);
			const text =
				typeof message.message === "string"
					? message.message.slice(0, 300)
					: "@mapsight/ol-bitmap: render failed";
			if (message.blocked === true || message.invalidRequest === true) {
				// The request was malformed or asked for a URL outside the
				// allowlist; that is the caller's error, not a sign the pool is
				// unhealthy.
				counters.invalidRequests += 1;
				breaker.release();
				job.reject(new MapBitmapWorkerError("invalid-request", text));
			} else if (message.timedOut === true) {
				counters.timeouts += 1;
				breaker.failure();
				job.reject(new MapBitmapWorkerError("timeout", text));
			} else {
				counters.renderErrors += 1;
				breaker.failure();
				job.reject(new MapBitmapWorkerError("render-error", text));
			}
		}

		handle.jobs += 1;
		const rss = readRssBytes(handle.pid);
		if (
			handle.jobs >= maxJobsPerWorker ||
			(rss !== null && rss > rssLimitBytes)
		) {
			counters.retired += 1;
			killWorker(handle, "retired");
			return;
		}
		handle.state = "ready";
		dispatch();
	}

	function onExit(
		handle: WorkerHandle,
		code: number | null,
		signal: NodeJS.Signals | null,
	): void {
		const wasStarting = handle.readyAt === null;
		const job = handle.job;
		finishJob(handle);
		if (handle.startupTimer) {
			clearTimeout(handle.startupTimer);
			handle.startupTimer = null;
		}
		handle.state = "dead";
		workers.delete(handle);

		if (job) {
			counters.crashes += 1;
			breaker.failure();
			job.reject(
				new MapBitmapWorkerError(
					"crash",
					`@mapsight/ol-bitmap: worker exited mid-render (${signal ?? `code ${code}`})`,
				),
			);
		}
		if (closing) {
			return;
		}
		if (wasStarting && handle.killReason !== "retired") {
			startupBackoffMs = Math.min(
				5000,
				Math.max(100, startupBackoffMs * 2),
			);
			if (respawnTimer) {
				clearTimeout(respawnTimer);
			}
			respawnTimer = setTimeout(() => {
				respawnTimer = null;
				fillWorkers();
			}, startupBackoffMs);
			respawnTimer.unref();
			return;
		}
		fillWorkers();
	}

	async function shutdown(): Promise<void> {
		closing = true;
		events.emit("closed");
		process.off("exit", onProcessExit);
		if (respawnTimer) {
			clearTimeout(respawnTimer);
			respawnTimer = null;
		}
		for (const job of queue.splice(0)) {
			if (job.timer) {
				clearTimeout(job.timer);
			}
			job.reject(
				new MapBitmapWorkerError(
					"closed",
					"@mapsight/ol-bitmap: worker pool closed",
				),
			);
		}
		const exits: Promise<void>[] = [];
		for (const worker of workers) {
			if (worker.job) {
				const active = worker.job;
				finishJob(worker);
				active.reject(
					new MapBitmapWorkerError(
						"closed",
						"@mapsight/ol-bitmap: worker pool closed",
					),
				);
			}
			exits.push(worker.exited);
			killWorker(worker, "close");
		}
		let fallback: NodeJS.Timeout | undefined;
		await Promise.race([
			Promise.all(exits),
			new Promise<void>((resolve) => {
				fallback = setTimeout(resolve, 3000);
				fallback.unref();
			}),
		]);
		clearTimeout(fallback);
	}

	if (options.eagerStart) {
		ensureStarted();
	}

	return {
		render(request) {
			if (closing) {
				return Promise.reject(
					new MapBitmapWorkerError(
						"closed",
						"@mapsight/ol-bitmap: worker pool is closed",
					),
				);
			}
			let snapshot: WorkerRenderRequest;
			try {
				// Queued jobs keep their own copy, so changes to the caller's
				// object after this point cannot reach a validated job.
				const copy: unknown = structuredClone(request);
				validateWorkerRenderRequest(copy, allowedOrigins);
				snapshot = copy;
			} catch (error) {
				counters.invalidRequests += 1;
				return Promise.reject(
					error instanceof MapBitmapWorkerError
						? error
						: new MapBitmapWorkerError(
								"invalid-request",
								(error as Error).message,
							),
				);
			}
			if (!breaker.tryAcquire()) {
				return Promise.reject(
					new MapBitmapWorkerError(
						"breaker-open",
						"@mapsight/ol-bitmap: worker circuit breaker is open",
					),
				);
			}
			if (queue.length >= maxQueue) {
				breaker.release();
				return Promise.reject(
					new MapBitmapWorkerError(
						"queue-full",
						`@mapsight/ol-bitmap: worker queue full (${maxQueue})`,
					),
				);
			}
			ensureStarted();
			const timeoutMs =
				snapshot.timeoutMs === undefined
					? defaultTimeoutMs
					: Math.max(250, Math.round(snapshot.timeoutMs));
			const deadline = performance.now() + timeoutMs;
			return new Promise<MapBitmap>((resolve, reject) => {
				const job: Job = {
					id: (jobSeq += 1),
					request: snapshot,
					deadline,
					resolve,
					reject,
					timer: null,
				};
				job.timer = setTimeout(() => {
					const idx = queue.indexOf(job);
					if (idx >= 0) {
						queue.splice(idx, 1);
						counters.timeouts += 1;
						breaker.release();
						reject(
							new MapBitmapWorkerError(
								"timeout",
								"@mapsight/ol-bitmap: deadline passed while queued",
							),
						);
					}
				}, timeoutMs);
				queue.push(job);
				dispatch();
			});
		},

		waitForReady(timeoutMs = startupTimeoutMs) {
			if (closing) {
				return Promise.reject(
					new MapBitmapWorkerError(
						"closed",
						"@mapsight/ol-bitmap: worker pool is closed",
					),
				);
			}
			ensureStarted();
			return new Promise<void>((resolve, reject) => {
				const check = () => {
					if (readyCount() >= poolSize) {
						cleanup();
						resolve();
					}
				};
				const onClosed = () => {
					cleanup();
					reject(
						new MapBitmapWorkerError(
							"closed",
							"@mapsight/ol-bitmap: worker pool closed",
						),
					);
				};
				const timer = setTimeout(() => {
					cleanup();
					reject(
						new MapBitmapWorkerError(
							"timeout",
							`@mapsight/ol-bitmap: ${readyCount()}/${poolSize} workers ready after ${timeoutMs}ms`,
						),
					);
				}, timeoutMs);
				const cleanup = () => {
					clearTimeout(timer);
					events.off("ready", check);
					events.off("closed", onClosed);
				};
				events.on("ready", check);
				events.once("closed", onClosed);
				check();
			});
		},

		stats(): MapBitmapWorkerPoolStats {
			return {
				...counters,
				queue: queue.length,
				readyWorkers: readyCount(),
				breaker: breaker.snapshot(),
			};
		},

		workerPids(): number[] {
			return [...workers]
				.filter((worker) => worker.state !== "dead")
				.map((worker) => worker.pid);
		},

		close() {
			closePromise ??= shutdown();
			return closePromise;
		},
	};
}
