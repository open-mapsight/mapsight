import {mkdirSync, readFileSync, rmSync, writeFileSync} from "node:fs";
import path from "node:path";

/**
 * Writes the files shown in docs/getting-started.md into the SPA starter, which
 * has all packages that the guide installs.
 */
const root = path.resolve(import.meta.dirname, "../..");
const target = path.join(
	root,
	"starters/mapsight-vite-spa-starter/getting-started.local",
);
const guide = readFileSync(path.join(root, "docs/getting-started.md"), "utf8");
const files = [
	...guide.matchAll(/^\*\*`([^`]+)`\*\*\n\n```\w+\n(.*?)^```$/gmsu),
];
if (files.length !== 5) {
	throw new Error(
		`Expected 5 files in docs/getting-started.md, found ${files.length}`,
	);
}

rmSync(target, {recursive: true, force: true});
for (const [, name, content] of files) {
	const file = path.join(target, name!);
	mkdirSync(path.dirname(file), {recursive: true});
	writeFileSync(file, content!);
}
