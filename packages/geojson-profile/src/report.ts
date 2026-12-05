// Deterministic Markdown and JSON renderers for validation and corpus audit
// runs. No timestamps: same input → byte-identical output.
import type {CorpusAudit} from "./audit.ts";
import type {Classification} from "./classify.ts";
import {OVERLAYS, ruleById} from "./overlays/index.ts";
import {
	type Finding,
	OVERLAY_ORDER,
	type OverlayId,
	type Status,
} from "./types.ts";

const BADGE: Record<Status, string> = {
	PASS: "PASS",
	WARN: "WARN",
	FAIL: "**FAIL**",
	"N/A": "N/A",
};
const SHORT: Record<OverlayId, string> = {
	geojson: "GeoJSON",
	core: "Core",
	"ui-common": "UI",
	"feature-list": "List",
	"tag-switcher": "Tags",
	"traffic-style": "Icons",
	"app-style": "App",
};

export interface PythonGate {
	available: boolean;
	version?: string;
	cells: number;
	agreeingCells: number;
	mismatches: Array<{file: string; overlay: string; part: string}>;
	reason?: string;
}

export function renderCorpusMarkdown(
	a: CorpusAudit,
	py: PythonGate,
	title = "Mapsight GeoJSON profile — corpus audit",
): string {
	const g = a.gate1.zodVsAjv;
	const L: string[] = [];
	L.push(`# ${title}`, "");
	L.push(
		`Corpus: ${a.corpus.files} files, ${a.corpus.features} features, ${a.corpus.positions} positions, ${(a.corpus.bytes / 1e6).toFixed(2)} MB (\`${a.corpus.dir}\`, sha256 of file hashes \`${a.corpus.sha256.slice(0, 16)}…\`).`,
	);
	if (a.options.app) {
		L.push(
			`App/style overlay evaluated with profile \`${a.options.app}\`.`,
			"",
		);
	} else {
		L.push("");
	}
	L.push("## Gates", "");
	L.push("| Gate | Result |", "|---|---|");
	L.push(
		`| Zod ↔ generated JSON Schema (Ajv 8, draft 2020-12): status **and** rule@feature sets, per overlay + composed, both levels | **${g.agreeingFiles}/${g.files} files**, ${g.agreeingCells}/${g.cells} matrix cells |`,
	);
	L.push(
		py.available
			? `| Zod ↔ python-jsonschema ${py.version ?? ""} on schemas/ files (applicability + error + strict rule@feature sets, isolated overlays) | **${py.agreeingCells}/${py.cells} cells** |`
			: `| Zod ↔ python-jsonschema | not run: ${py.reason ?? "unavailable"} |`,
	);
	L.push("");
	L.push(
		"Status per isolated overlay (GeoJSON base + that overlay): **FAIL** = contract violated, WARN = only strict-mode findings, PASS = clean, N/A = overlay not applicable (no trigger property). *Composed* = base + core + every applicable overlay.",
		"",
	);
	L.push(
		`| File | Features | Geometry | Bounds | ${OVERLAY_ORDER.map((o) => SHORT[o]).join(" | ")} | Composed | Zod=Ajv |`,
	);
	L.push(
		`|---|--:|---|---|${OVERLAY_ORDER.map(() => "---").join("|")}|---|---|`,
	);
	for (const f of a.files) {
		const geom = Object.entries(f.geometryTypes)
			.map(([t, n]) => `${t} ${n}`)
			.join(", ");
		L.push(
			`| ${f.name} | ${f.features} | ${geom} | ${f.bounds} | ${OVERLAY_ORDER.map((o) => BADGE[f.overlays[o].status]).join(" | ")} | ${BADGE[f.composed.status]} | ${f.agreement.zodAjv ? "✓" : "✗"} |`,
		);
	}
	L.push("");
	const counts = (st: Status) =>
		a.files.filter((f) => f.composed.status === st).length;
	L.push(
		`Composed verdicts: ${counts("PASS")} PASS · ${counts("WARN")} WARN · ${counts("FAIL")} FAIL.`,
		"",
	);
	L.push("## Findings by rule (composed profile, strict level)", "");
	L.push(
		"| Rule | Severity | Files | Findings | Why |",
		"|---|---|--:|--:|---|",
	);
	for (const r of a.ruleTotals) {
		L.push(
			`| \`${r.rule}\` | ${r.severity} | ${r.files} | ${r.findings} | ${ruleById(r.rule)?.why ?? ""} |`,
		);
	}
	L.push("");
	L.push("## Property inventory", "");
	L.push(
		"Every `properties` key in the corpus and the overlay that consumes it (— = not read by any Mapsight package or overlay).",
		"",
	);
	L.push(
		"| Property | Files | Features | Types | Overlay |",
		"|---|--:|--:|---|---|",
	);
	for (const p of a.properties) {
		L.push(
			`| \`${p.key}\` | ${p.files} | ${p.features} | ${Object.entries(
				p.types,
			)
				.map(([t, n]) => `${t} ${n}`)
				.join(", ")} | ${p.overlay ?? "—"} |`,
		);
	}
	L.push("");
	if (py.available && py.mismatches.length) {
		L.push("## Python mismatches", "");
		for (const m of py.mismatches.slice(0, 50)) {
			L.push(`- ${m.file} · ${m.overlay} · ${m.part}`);
		}
		L.push("");
	}
	return `${L.join("\n")}\n`;
}

// ------------------------------------------------------------ CLI reports

export interface FileReport {
	file: string;
	error?: string;
	classification?: Classification;
	agreement?: {agree: boolean; mismatches: number};
}

export function reportJson(
	reports: FileReport[],
	meta: Record<string, unknown>,
): string {
	const files = reports.map((r) => ({
		file: r.file,
		...(r.error ? {error: r.error} : {}),
		...(r.classification
			? {
					status: r.classification.composed.status,
					overlays: Object.fromEntries(
						OVERLAY_ORDER.map((o) => [
							o,
							{
								status: r.classification!.overlays[o].status,
								findings:
									r.classification!.overlays[o].strict.length,
							},
						]),
					),
					composed: r.classification.composed.overlays,
					findings: r.classification.composed.strict,
				}
			: {}),
		...(r.agreement ? {zodAjvAgreement: r.agreement} : {}),
	}));
	return `${JSON.stringify({...meta, files}, null, 2)}\n`;
}

function groupFindings(
	list: Finding[],
): Array<{rule: string; severity: string; count: number; features: string}> {
	const by = new Map<string, Finding[]>();
	for (const f of list) by.set(f.rule, [...(by.get(f.rule) ?? []), f]);
	return [...by].map(([rule, fs]) => {
		const idx = [
			...new Set(
				fs.map((f) =>
					f.feature === null ? "collection" : `#${f.feature}`,
				),
			),
		];
		return {
			rule,
			severity: fs[0]?.severity ?? "error",
			count: fs.length,
			features:
				idx.slice(0, 8).join(", ") +
				(idx.length > 8 ? ` … (+${idx.length - 8})` : ""),
		};
	});
}

export function reportMarkdown(
	reports: FileReport[],
	title = "Mapsight GeoJSON profile report",
): string {
	const L: string[] = [`# ${title}`, ""];
	L.push(
		`| File | ${OVERLAY_ORDER.map((o) => SHORT[o]).join(" | ")} | Verdict |`,
		`|---|${OVERLAY_ORDER.map(() => "---").join("|")}|---|`,
	);
	for (const r of reports) {
		if (!r.classification) {
			L.push(
				`| ${r.file} | ${OVERLAY_ORDER.map(() => "–").join(" | ")} | **ERROR** |`,
			);
			continue;
		}
		L.push(
			`| ${r.file} | ${OVERLAY_ORDER.map((o) => BADGE[r.classification!.overlays[o].status]).join(" | ")} | ${BADGE[r.classification.composed.status]} |`,
		);
	}
	for (const r of reports) {
		L.push("", `## ${r.file}`, "");
		if (r.error) {
			L.push(`Could not read: ${r.error}`);
			continue;
		}
		const c = r.classification!;
		L.push(
			`Profile: ${c.composed.overlays.map((o) => OVERLAYS[o].title).join(" + ")} → **${c.composed.status}**`,
			"",
		);
		const groups = groupFindings(c.composed.strict);
		if (!groups.length) {
			L.push("No findings.");
			continue;
		}
		L.push(
			"| Rule | Severity | Count | Where | What |",
			"|---|---|--:|---|---|",
		);
		for (const g of groups) {
			L.push(
				`| \`${g.rule}\` | ${g.severity} | ${g.count} | ${g.features} | ${ruleById(g.rule)?.title ?? ""} |`,
			);
		}
	}
	return `${L.join("\n")}\n`;
}
