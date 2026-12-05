// The committed JSON Schema artifact set (schemas/), generated from Zod.
import {createHash} from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import {composeProfile, detectJsonSchema} from "./compose.ts";
import {isObject} from "./dsl.ts";
import {OVERLAYS} from "./overlays/index.ts";
import {
	SCHEMA_BASE_ID,
	stringifySchema,
	toJsonSchema,
} from "./to-json-schema.ts";
import {
	type AppProfile,
	type Level,
	OVERLAY_ORDER,
	type OverlayId,
} from "./types.ts";
import {PACKAGE_NAME} from "./version.ts";

export const ROOT = path.resolve(import.meta.dirname, "..");
export const EXAMPLE_APP_PATH = path.join(
	ROOT,
	"profiles/example-app.app.json",
);

export function loadAppProfile(file: string): AppProfile {
	const raw: unknown = JSON.parse(fs.readFileSync(file, "utf8"));
	if (
		!isObject(raw) ||
		typeof raw.name !== "string" ||
		typeof raw.title !== "string" ||
		!isObject(raw.properties)
	) {
		throw new Error(
			`${file}: not an app profile ({name, title, properties})`,
		);
	}
	return raw as unknown as AppProfile;
}

export const EXAMPLE_APP: AppProfile = loadAppProfile(EXAMPLE_APP_PATH);

/** Named composed profiles shipped under schemas/profiles/. */
export const NAMED_PROFILES: Array<{
	name: string;
	overlays: OverlayId[];
	title: string;
}> = [
	{name: "mapsight-core", overlays: ["core"], title: "Mapsight core profile"},
	{
		name: "mapsight-ui-feature-list",
		overlays: ["core", "ui-common", "feature-list"],
		title: "Mapsight UI: common fields + feature list",
	},
	{
		name: "mapsight-ui-tags",
		overlays: ["core", "tag-switcher"],
		title: "Mapsight UI: tag switcher",
	},
	{
		name: "mapsight-traffic-style",
		overlays: ["core", "traffic-style"],
		title: "Mapsight traffic-style runtime icons",
	},
	{
		name: "mapsight-full",
		overlays: [
			"core",
			"ui-common",
			"feature-list",
			"tag-switcher",
			"traffic-style",
		],
		title: "Mapsight full profile (all generic overlays)",
	},
];

export interface SchemaFile {
	path: string;
	kind: "overlay" | "profile" | "detect";
	overlays: OverlayId[];
	level?: Level;
	content: string;
}

export function buildSchemaFiles(): SchemaFile[] {
	const files: SchemaFile[] = [];
	const levels: Level[] = ["error", "strict"];
	for (const id of OVERLAY_ORDER) {
		const options = id === "app-style" ? {app: EXAMPLE_APP} : {};
		const name = id === "app-style" ? `app-style.${EXAMPLE_APP.name}` : id;
		for (const level of levels) {
			const p = composeProfile({overlays: [id], level, options});
			const file = `overlays/${name}${level === "strict" ? ".strict" : ""}.schema.json`;
			const schema = toJsonSchema(p, {
				idPath: file,
				title: `Overlay: ${OVERLAYS[id].title}${id === "app-style" ? ` — ${EXAMPLE_APP.title}` : ""}${level === "strict" ? " (strict)" : ""}`,
			});
			files.push({
				path: file,
				kind: "overlay",
				overlays: p.overlays,
				level,
				content: stringifySchema(schema),
			});
		}
		if (OVERLAYS[id].triggers !== "always") {
			const {$schema, ...probe} = detectJsonSchema(id, options);
			const detect = {
				$schema,
				$id: `${SCHEMA_BASE_ID}detect/${name}.detect.schema.json`,
				...probe,
			};
			files.push({
				path: `detect/${name}.detect.schema.json`,
				kind: "detect",
				overlays: [id],
				content: stringifySchema(detect),
			});
		}
	}
	for (const np of NAMED_PROFILES) {
		for (const level of levels) {
			const p = composeProfile({overlays: np.overlays, level});
			const file = `profiles/${np.name}${level === "strict" ? ".strict" : ""}.schema.json`;
			const schema = toJsonSchema(p, {
				idPath: file,
				title: `${np.title}${level === "strict" ? " (strict)" : ""}`,
			});
			files.push({
				path: file,
				kind: "profile",
				overlays: p.overlays,
				level,
				content: stringifySchema(schema),
			});
		}
	}
	const index = files.map((f) => ({
		path: f.path,
		kind: f.kind,
		overlays: f.overlays,
		level: f.level,
		sha256: createHash("sha256").update(f.content).digest("hex"),
		bytes: Buffer.byteLength(f.content),
	}));
	files.push({
		path: "index.json",
		kind: "profile",
		overlays: [],
		content: `${JSON.stringify({generator: PACKAGE_NAME, files: index}, null, 2)}\n`,
	});
	return files;
}

/** Write (or with check=true, compare) the schema set under `dir`. Returns stale paths. */
export function syncSchemaFiles(dir: string, check = false): string[] {
	const stale: string[] = [];
	for (const f of buildSchemaFiles()) {
		const target = path.join(dir, f.path);
		const current = fs.existsSync(target)
			? fs.readFileSync(target, "utf8")
			: null;
		if (current === f.content) continue;
		stale.push(f.path);
		if (!check) {
			fs.mkdirSync(path.dirname(target), {recursive: true});
			fs.writeFileSync(target, f.content);
		}
	}
	return stale;
}
