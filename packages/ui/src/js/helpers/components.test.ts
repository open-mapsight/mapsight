import {globSync, readFileSync} from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";

import {expect, it} from "vitest";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (file: string) => readFileSync(path.join(root, file), "utf8");

it("imports every file that declares a slot, so that TypeScript hosts see its name", () => {
	const declaring = globSync("components/**/*.{ts,tsx}", {cwd: root})
		.filter((file) => read(file).includes("interface ComponentProps {"))
		.map((file) => `../${file.replace(/\.tsx?$/, "")}`);
	expect(declaring).not.toEqual([]);

	const imports = read("helpers/components.ts");
	expect(
		declaring.filter((file) => !imports.includes(`from "${file}"`)),
	).toEqual([]);
});

it("exports the built-in part of every replaceable component for use in a host's part", () => {
	const replaceable = globSync("components/**/*.tsx", {cwd: root}).filter(
		(file) =>
			read(file).includes("export default makeReplaceableComponent("),
	);
	expect(replaceable).not.toEqual([]);
	expect(
		replaceable.filter((file) => !/ as NonReplaceable\w+/.test(read(file))),
	).toEqual([]);
});
