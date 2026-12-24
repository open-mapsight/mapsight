/** Prints the modules that a page loads at once with the given entry. */
import {createRequire} from "node:module";

import type {Vite} from "vitest/node";

// Run Vite outside Vitest's VM pool so Rolldown can use its native bindings.
const requireFromVitest = createRequire(import.meta.resolve("vitest/node"));
const {build} = requireFromVitest("vite") as typeof Vite;

const result = await build({
	configFile: false,
	logLevel: "silent",
	build: {
		write: false,
		minify: false,
		rolldownOptions: {input: process.argv.slice(2)},
	},
});
const chunks = (Array.isArray(result) ? result : [result])
	.flatMap((bundle) => ("output" in bundle ? bundle.output : []))
	.filter((file) => file.type === "chunk");

const initial = new Set(chunks.filter((chunk) => chunk.isEntry));
for (const chunk of initial) {
	for (const imported of chunk.imports) {
		const next = chunks.find(({fileName}) => fileName === imported);
		if (next) {
			initial.add(next);
		}
	}
}
for (const chunk of initial) {
	console.log(chunk.moduleIds.join("\n"));
}
