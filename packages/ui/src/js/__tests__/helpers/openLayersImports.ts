import {createRequire} from "node:module";

import type {Vite} from "vitest/node";

// Run Vite outside Vitest's VM pool so Rolldown can use its native bindings.
const requireFromVitest = createRequire(import.meta.resolve("vitest/node"));
const {build} = requireFromVitest("vite") as typeof Vite;

const forbidden = ["ol", "@mapsight/lib-ol"];
const entries: string[] = [];
for (const arg of process.argv.slice(2)) {
	if (arg.startsWith("--forbid=")) {
		forbidden.push(arg.slice("--forbid=".length));
	} else {
		entries.push(arg);
	}
}

await build({
	configFile: false,
	logLevel: "silent",
	build: {
		write: false,
		minify: false,
		rolldownOptions: {
			input: entries,
			treeshake: false,
			external(id, importer) {
				if (
					!forbidden.some(
						(pkg) => id === pkg || id.startsWith(`${pkg}/`),
					)
				)
					return false;
				process.stdout.write(`${importer} imports ${id}\n`);
				return true;
			},
		},
	},
});
