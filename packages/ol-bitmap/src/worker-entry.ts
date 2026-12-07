/**
 * Isolated child worker process driven over IPC by `worker-pool.ts`.
 *
 * Imports `./install-ol-node-env` first so OpenLayers activates its
 * `WORKER_OFFSCREEN_CANVAS` path before any `ol` module loads.
 */
import "./install-ol-node-env.ts";

import {Worker} from "node:worker_threads";

import CircleStyle from "ol/style/Circle.js";
import Fill from "ol/style/Fill.js";
import Stroke from "ol/style/Stroke.js";
import Style from "ol/style/Style.js";

import {createMapBitmapRenderer} from "./create-renderer.ts";
import {egressStats, installWorkerEgressGuard} from "./egress-guard.ts";
import type {LayerSpec, MapBitmapRenderer} from "./types.ts";
import type {
	SerializedPattern,
	WorkerInboundMessage,
	WorkerOutboundMessage,
	WorkerRenderRequest,
	WorkerVectorStyle,
} from "./worker-protocol.ts";

const bootStarted = performance.now();

if (typeof process.send !== "function") {
	throw new Error("@mapsight/ol-bitmap worker must be spawned with IPC");
}

const send = (message: WorkerOutboundMessage): void => {
	process.send?.(message);
};

// If the parent crashes while our main thread is wedged, this watchdog notices
// reparenting and SIGKILLs us so no worker outlives the parent.
const orphanWatchdog = new Worker(
	`const {workerData} = require("node:worker_threads");
	setInterval(() => {
		if (process.ppid !== workerData.ppid) process.kill(process.pid, "SIGKILL");
	}, 250);`,
	{eval: true, workerData: {ppid: process.ppid}},
);
orphanWatchdog.unref();
process.on("disconnect", () => {
	// eslint-disable-next-line n/no-process-exit -- isolated child worker process exit
	process.exit(0);
});

function parsePatterns(raw: string | undefined): RegExp[] {
	if (!raw) {
		return [];
	}
	const parsed = JSON.parse(raw) as SerializedPattern[];
	return parsed.map(({source, flags}) => new RegExp(source, flags));
}

installWorkerEgressGuard({
	allowedOrigins: (process.env.OL_BITMAP_ALLOWED_ORIGINS ?? "")
		.split(",")
		.filter(Boolean),
	allowedPathPatterns: parsePatterns(
		process.env.OL_BITMAP_ALLOWED_PATH_PATTERNS,
	),
});

function buildVectorStyles(spec: WorkerVectorStyle): Style[] {
	const styles: Style[] = [];
	const pointRadius = spec.pointRadius ?? 10;

	if (spec.haloColor) {
		const haloWidth = spec.haloWidth ?? (spec.strokeWidth ?? 4) + 4;
		styles.push(
			new Style({
				fill: spec.fillColor
					? new Fill({color: spec.fillColor})
					: undefined,
				stroke: new Stroke({
					color: spec.haloColor,
					width: haloWidth,
					lineDash: spec.lineDash,
				}),
				image: new CircleStyle({
					radius: pointRadius + 4,
					fill: new Fill({color: spec.haloColor}),
				}),
			}),
		);
	}

	styles.push(
		new Style({
			fill:
				!spec.haloColor && spec.fillColor
					? new Fill({color: spec.fillColor})
					: undefined,
			stroke: spec.strokeColor
				? new Stroke({
						color: spec.strokeColor,
						width: spec.strokeWidth ?? 4,
						lineDash: spec.lineDash,
					})
				: undefined,
			image: new CircleStyle({
				radius: pointRadius,
				fill: new Fill({
					color: spec.pointFillColor ?? spec.strokeColor ?? "#dc2626",
				}),
				stroke: new Stroke({
					color: spec.pointStrokeColor ?? "#ffffff",
					width: spec.pointStrokeWidth ?? 3,
				}),
			}),
		}),
	);

	return styles;
}

async function handleRender(
	id: number,
	request: WorkerRenderRequest,
): Promise<void> {
	const layers: LayerSpec[] = request.layers.map((layer) => {
		if (layer.type === "xyz") {
			return {
				type: "xyz",
				url: layer.url,
				maxZoom: layer.maxZoom,
			};
		}
		return {
			type: "vector",
			features: layer.features,
			style: buildVectorStyles(layer.style),
			declutter: false,
		};
	});

	let renderer: MapBitmapRenderer;
	try {
		renderer = await createMapBitmapRenderer({
			width: request.width,
			height: request.height,
			view: request.view,
			layers,
			pixelRatio: request.pixelRatio,
			timeoutMs: request.timeoutMs,
			userAgent: request.userAgent,
			background: request.background,
			failOnTileError: request.failOnTileError ?? true,
		});
	} catch (error) {
		// Building the renderer only parses the request (size, view, GeoJSON),
		// so a failure here is the caller's error, not the worker's.
		send({
			type: "error",
			id,
			message: errorText(error),
			invalidRequest: true,
		});
		return;
	}
	// Workers run one job at a time, so any refusal during this render
	// belongs to this request.
	const blockedBefore = egressStats().blocked;
	try {
		const bitmap = await renderer.render();
		if (egressStats().blocked > blockedBefore) {
			send({
				type: "error",
				id,
				message:
					"@mapsight/ol-bitmap: a tile URL was refused by the egress allowlist",
				blocked: true,
			});
			return;
		}
		send({
			type: "result",
			id,
			buffer: bitmap.buffer,
			width: bitmap.width,
			height: bitmap.height,
			elapsedMs: bitmap.elapsedMs,
		});
	} catch (error) {
		const text = errorText(error);
		const blocked = egressStats().blocked > blockedBefore;
		const timedOut =
			!blocked &&
			error instanceof Error &&
			(error.name === "TimeoutError" ||
				/timed out|aborted due to timeout/i.test(text));
		send({
			type: "error",
			id,
			message: text,
			...(blocked ? {blocked: true} : {}),
			...(timedOut ? {timedOut: true} : {}),
		});
	} finally {
		renderer.dispose();
	}
}

function errorText(error: unknown): string {
	return (error instanceof Error ? error.message : String(error)).slice(
		0,
		300,
	);
}

process.on("message", (message: WorkerInboundMessage) => {
	if (message?.type === "shutdown") {
		// eslint-disable-next-line n/no-process-exit -- isolated child worker process exit
		process.exit(0);
	}
	if (message?.type === "render") {
		void handleRender(message.id, message.request).catch(
			(error: unknown) => {
				send({
					type: "error",
					id: message.id,
					message: errorText(error),
				});
			},
		);
	}
});

send({
	type: "ready",
	pid: process.pid,
	bootMs: Math.round(performance.now() - bootStarted),
});
