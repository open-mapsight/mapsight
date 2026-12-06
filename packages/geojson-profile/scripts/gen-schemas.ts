// Regenerate schemas/ from the Zod overlays (`--check` fails on drift instead).
import path from "node:path";

import {ROOT, syncSchemaFiles} from "../src/schemas.ts";

const check = process.argv.includes("--check");
const stale = syncSchemaFiles(path.join(ROOT, "schemas"), check);
if (check && stale.length) {
	console.error(
		`schemas/ is stale (${stale.length} files): ${stale.join(", ")}\nrun: node scripts/gen-schemas.ts`,
	);
	process.exitCode = 1;
} else {
	console.log(
		check
			? "schemas/ up to date"
			: `schemas/: ${stale.length} file(s) written`,
	);
}
