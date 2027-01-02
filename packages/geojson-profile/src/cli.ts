#!/usr/bin/env node
// mapsight-geojson-profile — Mapsight GeoJSON profile CLI.
import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {parseArgs} from "node:util";

import {classify, compareClassifications} from "./classify.ts";
import {composeProfile} from "./compose.ts";
import {normalizeIds} from "./id-audit.ts";
import {OVERLAYS, allRules, isOverlayId} from "./overlays/index.ts";
import {type FileReport, reportJson, reportMarkdown} from "./report.ts";
import {ROOT, loadAppProfile, syncSchemaFiles} from "./schemas.ts";
import {stringifySchema, toJsonSchema} from "./to-json-schema.ts";
import {
	OVERLAY_ORDER,
	type OverlayId,
	type ProfileOptions,
	type Status,
} from "./types.ts";
import {BACKENDS, type BackendName} from "./validate.ts";
import {CLI_NAME} from "./version.ts";

function readPackageVersion(): string {
	try {
		const pkg = JSON.parse(
			fs.readFileSync(path.join(ROOT, "package.json"), "utf8"),
		) as {version?: unknown};
		return typeof pkg.version === "string" ? pkg.version : "0.0.0";
	} catch {
		return "0.0.0";
	}
}

const VERSION = readPackageVersion();

const HELP = `${CLI_NAME} ${VERSION} — validate GeoJSON against the Mapsight GeoJSON profile

Usage:
  ${CLI_NAME} validate <file|dir>... [options]   check files (dirs: *.geojson, *.json)
  ${CLI_NAME} schema [options]                   print the composed JSON Schema (draft 2020-12)
  ${CLI_NAME} schemas [--check] [--out DIR]      regenerate (or check) the schemas/ artifact set
  ${CLI_NAME} rules [--format md|json]           list every rule of the capability registry
  ${CLI_NAME} normalize <file> [--strategy copy-missing|feature-wins] [--out FILE]
                                                 copy the missing id side (importer normaliser)

Options:
  --overlays auto|LIST   overlays to apply (comma list of: ${OVERLAY_ORDER.join(", ")}); default auto
  --level error|strict   schema command only: contract or strict (contract + warnings); default error
  --list-icons           feature list renders icons (mapsightIconId required)
  --app FILE             app/style profile JSON (enables the app-style overlay)
  --backend zod|ajv|both validator; both = cross-check, exit 3 on disagreement; default zod
  --format text|json|md  report format; default text
  --out FILE             write the report to FILE instead of stdout
  --fail-on error|warning  exit 1 on FAIL (default) or on WARN too

Exit codes: 0 ok · 1 profile failed · 2 usage or input error · 3 Zod/Ajv disagreement`;

class UsageError extends Error {}

function expand(inputs: string[]): string[] {
	const out: string[] = [];
	for (const p of inputs) {
		if (!fs.existsSync(p)) {
			throw new UsageError(`no such file or directory: ${p}`);
		}
		if (fs.statSync(p).isDirectory()) {
			for (const n of fs.readdirSync(p).sort()) {
				if (/\.(geo)?json$/i.test(n)) out.push(path.join(p, n));
			}
		} else {
			out.push(p);
		}
	}
	return out;
}

function parseOverlays(v: string | undefined): "auto" | OverlayId[] {
	if (!v || v === "auto") return "auto";
	const ids = v
		.split(",")
		.map((s) => s.trim())
		.filter(Boolean);
	for (const id of ids) {
		if (!isOverlayId(id)) {
			throw new UsageError(
				`unknown overlay "${id}" (known: ${OVERLAY_ORDER.join(", ")})`,
			);
		}
	}
	return ids as OverlayId[];
}

function profileOptions(values: {
	"list-icons"?: boolean;
	app?: string;
}): ProfileOptions {
	return {
		listIcons: Boolean(values["list-icons"]),
		app: values.app ? loadAppProfile(values.app) : undefined,
	};
}

function write(out: string | undefined, text: string): void {
	if (out) fs.writeFileSync(out, text);
	else process.stdout.write(text);
}

const STATUS_ORDER: Status[] = ["FAIL", "WARN", "PASS", "N/A"];
const SHORT: Record<OverlayId, string> = {
	geojson: "geojson",
	core: "core",
	"ui-common": "ui",
	"feature-list": "list",
	"tag-switcher": "tags",
	"traffic-style": "icons",
	"app-style": "app",
};

function textReport(reports: FileReport[]): string {
	const L: string[] = [];
	for (const r of reports) {
		if (r.error) {
			L.push(`ERROR ${r.file}: ${r.error}`);
			continue;
		}
		const c = r.classification!;
		const cols = OVERLAY_ORDER.filter((o) => c.overlays[o].status !== "N/A")
			.map((o) => `${SHORT[o]} ${c.overlays[o].status}`)
			.join(" · ");
		L.push(
			`${c.composed.status.padEnd(4)}  ${r.file}  [${cols}]${r.agreement ? (r.agreement.agree ? "  zod=ajv ✓" : `  zod≠ajv (${r.agreement.mismatches})`) : ""}`,
		);
		const byRule = new Map<
			string,
			{n: number; severity: string; first: string}
		>();
		for (const f of c.composed.strict) {
			const e = byRule.get(f.rule) ?? {
				n: 0,
				severity: f.severity,
				first:
					f.feature === null ? "collection" : `feature #${f.feature}`,
			};
			e.n++;
			byRule.set(f.rule, e);
		}
		for (const [rule, e] of [...byRule].sort((a, b) =>
			a[1].severity === b[1].severity
				? a[0].localeCompare(b[0])
				: a[1].severity === "error"
					? -1
					: 1,
		)) {
			L.push(
				`      ${e.severity === "error" ? "✗" : "!"} ${rule} ×${e.n} (first: ${e.first}) — ${allRules().find((x) => x.id === rule)?.title ?? ""}`,
			);
		}
	}
	const counts = STATUS_ORDER.map(
		(s) =>
			[
				s,
				reports.filter((r) => r.classification?.composed.status === s)
					.length,
			] as const,
	).filter(([, n]) => n);
	L.push(
		"",
		`${reports.length} file(s): ${counts.map(([s, n]) => `${n} ${s}`).join(", ")}${reports.some((r) => r.error) ? `, ${reports.filter((r) => r.error).length} ERROR` : ""}`,
	);
	return `${L.join("\n")}\n`;
}

function cmdValidate(argv: string[]): number {
	const {values, positionals} = parseArgs({
		args: argv,
		allowPositionals: true,
		options: {
			overlays: {type: "string"},
			"list-icons": {type: "boolean"},
			app: {type: "string"},
			backend: {type: "string", default: "zod"},
			format: {type: "string", default: "text"},
			out: {type: "string"},
			"fail-on": {type: "string", default: "error"},
		},
	});
	if (!positionals.length) {
		throw new UsageError("validate needs at least one file or directory");
	}
	if (!["zod", "ajv", "both"].includes(values.backend)) {
		throw new UsageError("--backend must be zod, ajv or both");
	}
	if (!["text", "json", "md"].includes(values.format)) {
		throw new UsageError("--format must be text, json or md");
	}
	if (!["error", "warning"].includes(values["fail-on"])) {
		throw new UsageError("--fail-on must be error or warning");
	}
	const overlays = parseOverlays(values.overlays);
	const options = profileOptions(values);
	if (overlays !== "auto" && overlays.includes("app-style") && !options.app) {
		throw new UsageError("overlay app-style needs --app FILE");
	}
	const primary =
		BACKENDS[
			(values.backend === "both" ? "zod" : values.backend) as BackendName
		];
	const reports: FileReport[] = [];
	for (const file of expand(positionals)) {
		let doc: unknown;
		try {
			doc = JSON.parse(fs.readFileSync(file, "utf8")) as unknown;
		} catch (e) {
			reports.push({file, error: (e as Error).message});
			continue;
		}
		const classification = classify(doc, primary, {overlays, options});
		const report: FileReport = {file, classification};
		if (values.backend === "both") {
			const cmp = compareClassifications(
				classification,
				classify(doc, BACKENDS.ajv, {overlays, options}),
			);
			report.agreement = {
				agree: cmp.agree,
				mismatches: cmp.mismatches.length,
			};
		}
		reports.push(report);
	}
	const meta = {
		tool: `${CLI_NAME} ${VERSION}`,
		backend: values.backend,
		overlays,
		options: {listIcons: options.listIcons, app: options.app?.name ?? null},
	};
	write(
		values.out,
		values.format === "json"
			? reportJson(reports, meta)
			: values.format === "md"
				? reportMarkdown(reports)
				: textReport(reports),
	);
	if (reports.some((r) => r.agreement && !r.agreement.agree)) return 3;
	if (reports.some((r) => r.error)) return 2;
	const failing = (s: Status) =>
		s === "FAIL" || (values["fail-on"] === "warning" && s === "WARN");
	return reports.some((r) => failing(r.classification!.composed.status))
		? 1
		: 0;
}

function cmdSchema(argv: string[]): number {
	const {values} = parseArgs({
		args: argv,
		options: {
			overlays: {type: "string"},
			level: {type: "string", default: "error"},
			"list-icons": {type: "boolean"},
			app: {type: "string"},
			out: {type: "string"},
		},
	});
	const overlays = parseOverlays(values.overlays ?? "core");
	if (overlays === "auto") {
		throw new UsageError("schema needs an explicit --overlays list");
	}
	if (values.level !== "error" && values.level !== "strict") {
		throw new UsageError("--level must be error or strict");
	}
	const profile = composeProfile({
		overlays,
		level: values.level,
		options: profileOptions(values),
	});
	write(values.out, stringifySchema(toJsonSchema(profile)));
	return 0;
}

function cmdSchemas(argv: string[]): number {
	const {values} = parseArgs({
		args: argv,
		options: {check: {type: "boolean"}, out: {type: "string"}},
	});
	const dir = values.out ?? path.join(ROOT, "schemas");
	const stale = syncSchemaFiles(dir, values.check);
	if (values.check && stale.length) {
		console.error(`stale: ${stale.join(", ")}`);
		return 1;
	}
	console.log(
		values.check
			? `${dir}: up to date`
			: `${dir}: ${stale.length} file(s) written`,
	);
	return 0;
}

function cmdRules(argv: string[]): number {
	const {values} = parseArgs({
		args: argv,
		options: {format: {type: "string", default: "md"}},
	});
	const rules = allRules();
	if (values.format === "json") {
		write(undefined, `${JSON.stringify(rules, null, 2)}\n`);
		return 0;
	}
	const L = [
		"| Rule | Overlay | Severity | Kind | What | Evidence |",
		"|---|---|---|---|---|---|",
	];
	for (const r of rules) {
		L.push(
			`| \`${r.id}\` | ${OVERLAYS[r.overlay].title} | ${r.severity} | ${r.kind} | ${r.title} | ${r.evidence ?? ""} |`,
		);
	}
	write(undefined, `${L.join("\n")}\n`);
	return 0;
}

function cmdNormalize(argv: string[]): number {
	const {values, positionals} = parseArgs({
		args: argv,
		allowPositionals: true,
		options: {
			strategy: {type: "string", default: "copy-missing"},
			out: {type: "string"},
		},
	});
	const target = positionals[0];
	if (positionals.length !== 1 || !target) {
		throw new UsageError("normalize takes exactly one file");
	}
	if (
		values.strategy !== "copy-missing" &&
		values.strategy !== "feature-wins"
	) {
		throw new UsageError("--strategy must be copy-missing or feature-wins");
	}
	const doc: unknown = JSON.parse(fs.readFileSync(target, "utf8"));
	const {doc: out, changed} = normalizeIds(doc, values.strategy);
	write(values.out, `${JSON.stringify(out)}\n`);
	console.error(
		`normalize (${values.strategy}): ${changed} feature(s) changed`,
	);
	return 0;
}

export function main(argv: string[]): number {
	const [cmd, ...rest] = argv;
	try {
		switch (cmd) {
			case "validate":
				return cmdValidate(rest);
			case "schema":
				return cmdSchema(rest);
			case "schemas":
				return cmdSchemas(rest);
			case "rules":
				return cmdRules(rest);
			case "normalize":
				return cmdNormalize(rest);
			case undefined:
			case "-h":
			case "--help":
			case "help":
				console.log(HELP);
				return cmd === undefined ? 2 : 0;
			case "--version":
				console.log(VERSION);
				return 0;
			default:
				throw new UsageError(`unknown command "${cmd}"`);
		}
	} catch (e) {
		if (
			e instanceof UsageError ||
			(e as {code?: string}).code?.startsWith("ERR_PARSE_ARGS")
		) {
			console.error(
				`${CLI_NAME}: ${(e as Error).message}\n(run ${CLI_NAME} --help)`,
			);
			return 2;
		}
		throw e;
	}
}

function isDirectRun(): boolean {
	const entry = process.argv[1];
	if (!entry) return false;
	try {
		return (
			fs.realpathSync(path.resolve(entry)) ===
			fs.realpathSync(fileURLToPath(import.meta.url))
		);
	} catch {
		return false;
	}
}

if (isDirectRun()) {
	process.exitCode = main(process.argv.slice(2));
}
