// @vitest-environment node
import path from "node:path";
import {fileURLToPath} from "node:url";

import {compileString} from "sass";
import {describe, expect, it} from "vitest";

import {declarations} from "./helpers/css";

const packageRoot = path.resolve(
	path.dirname(fileURLToPath(import.meta.url)),
	"../../..",
);
const scssRoot = path.join(packageRoot, "src/scss");

const GROUPS = ".ms3-switcher-header__count";
const ENTRIES = ".ms3-tag-switcher .ms3-layer-switcher__entry__count";
const MORE_THAN_ONE = ':not([data-ms3-count=""]):not([data-ms3-count="1"])';

function displays(option: string, value: string, independent = true) {
	const {css} = compileString(
		`@use "variables" with (\n\t$ms3-iconPath: "icons/",\n\t${independent ? "$ms3-future-v8-independentTagCounts: true," : ""}\n\t$ms3-option-showFeatureCountsInTagSwitcher${option}: ${value}\n);\n@use "default";\n`,
		{
			loadPaths: [scssRoot, path.join(packageRoot, "node_modules")],
			quietDeps: true,
		},
	);
	return Object.fromEntries(
		declarations(css)
			.filter(({property}) => property === "display")
			.map(({selector, value}) => [selector, value]),
	);
}

describe.each([
	["Groups", GROUPS, ENTRIES],
	["Entries", ENTRIES, GROUPS],
])("showFeatureCountsInTagSwitcher%s", (option, own, other) => {
	it.each(["never", "always", "moreThanOne"])(
		"%s changes only its own counts",
		(value) => {
			const display = displays(option, value);

			expect(display[own]).toBe(
				value === "always" ? "inline-block" : "none",
			);
			expect(display[own + MORE_THAN_ONE]).toBe(
				value === "moreThanOne" ? "inline-block" : undefined,
			);
			expect(display[other]).toBe("none");
			expect(display[other + MORE_THAN_ONE]).toBeUndefined();
		},
		// compiles the whole stylesheet, which is slow on a busy machine
		30_000,
	);
});

it("keeps group counts in control of both levels by default", () => {
	const groups = displays("Groups", "always", false);
	expect(groups[GROUPS]).toBe("inline-block");
	expect(groups[ENTRIES]).toBe("inline-block");
	expect(displays("Entries", "always", false)[ENTRIES]).toBe("none");
}, 30000);
