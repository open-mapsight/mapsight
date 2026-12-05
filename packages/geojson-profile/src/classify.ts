// Per-overlay classification of one document with one backend.
//
// For overlay X (isolated profile = GeoJSON base + X):
//   N/A  — auto mode and X's applicability probe is false
//   FAIL — findings at contract level ("error")
//   WARN — no contract findings, but findings at strict level
//   PASS — neither
// The composed column validates base + core + every applicable overlay.
import {type Backend, findingKeys} from "./findings.ts";
import {OVERLAYS} from "./overlays/index.ts";
import {
	type Finding,
	OVERLAY_ORDER,
	type OverlayId,
	type ProfileOptions,
	type Status,
} from "./types.ts";

export interface OverlayResult {
	status: Status;
	error: Finding[];
	strict: Finding[];
}

export interface Classification {
	backend: string;
	overlays: Record<OverlayId, OverlayResult>;
	composed: OverlayResult & {overlays: OverlayId[]};
}

export interface ClassifyOptions {
	/** "auto" = applicability probes decide; otherwise exactly these overlays (+ geojson). */
	overlays?: "auto" | OverlayId[];
	options?: ProfileOptions;
}

function statusOf(error: Finding[], strict: Finding[]): Status {
	if (error.length) return "FAIL";
	return strict.length ? "WARN" : "PASS";
}

export function classify(
	doc: unknown,
	backend: Backend,
	opts: ClassifyOptions = {},
): Classification {
	const options = opts.options ?? {};
	const mode = opts.overlays ?? "auto";
	const available = OVERLAY_ORDER.filter(
		(id) => id !== "app-style" || Boolean(options.app),
	);
	const applicable = (id: OverlayId) =>
		mode === "auto"
			? available.includes(id) && backend.detect(id, doc, options)
			: id === "geojson" || mode.includes(id);

	const overlays = {} as Record<OverlayId, OverlayResult>;
	for (const id of OVERLAY_ORDER) {
		if (!applicable(id)) {
			overlays[id] = {status: "N/A", error: [], strict: []};
			continue;
		}
		const error = backend.validate(
			{overlays: [id], level: "error", options},
			doc,
		);
		const strict = backend.validate(
			{overlays: [id], level: "strict", options},
			doc,
		);
		overlays[id] = {status: statusOf(error, strict), error, strict};
	}
	const used = OVERLAY_ORDER.filter((id) => overlays[id].status !== "N/A");
	const error = backend.validate(
		{overlays: used, level: "error", options},
		doc,
	);
	const strict = backend.validate(
		{overlays: used, level: "strict", options},
		doc,
	);
	return {
		backend: backend.name,
		overlays,
		composed: {
			status: statusOf(error, strict),
			error,
			strict,
			overlays: used,
		},
	};
}

export interface Agreement {
	agree: boolean;
	mismatches: Array<{
		column: string;
		level: "status" | "error" | "strict";
		a: string[];
		b: string[];
	}>;
}

/** Compare two classifications: statuses and the distinct rule@feature sets per level. */
export function compareClassifications(
	a: Classification,
	b: Classification,
): Agreement {
	const mismatches: Agreement["mismatches"] = [];
	const columns: Array<[string, OverlayResult, OverlayResult]> = [
		...OVERLAY_ORDER.map(
			(id) =>
				[id, a.overlays[id], b.overlays[id]] as [
					string,
					OverlayResult,
					OverlayResult,
				],
		),
		["composed", a.composed, b.composed],
	];
	for (const [column, x, y] of columns) {
		if (x.status !== y.status) {
			mismatches.push({
				column,
				level: "status",
				a: [x.status],
				b: [y.status],
			});
		}
		for (const level of ["error", "strict"] as const) {
			const kx = findingKeys(x[level]);
			const ky = findingKeys(y[level]);
			if (kx.join("\n") !== ky.join("\n")) {
				mismatches.push({column, level, a: kx, b: ky});
			}
		}
	}
	return {agree: mismatches.length === 0, mismatches};
}

export function overlayTitle(id: OverlayId): string {
	return OVERLAYS[id].title;
}
