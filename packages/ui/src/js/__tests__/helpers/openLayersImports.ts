import {createRequire} from "node:module";

import type {Vite} from "vitest/node";

// Run Vite outside Vitest's VM pool so Rolldown can use its native bindings.
const requireFromVitest = createRequire(import.meta.resolve("vitest/node"));
const {build} = requireFromVitest("vite") as typeof Vite;

await build({
	configFile: false,
	logLevel: "silent",
	build: {
		write: false,
		minify: false,
		rolldownOptions: {
			input: process.argv.slice(2),
			treeshake: false,
			external(id, importer) {
				if (!/^(ol|@mapsight\/lib-ol)(\/|$)/.test(id)) return false;
				process.stdout.write(`${importer} imports ${id}\n`);
				return true;
			},
		},
	},
});
