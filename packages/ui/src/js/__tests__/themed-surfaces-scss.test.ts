// @vitest-environment node
import {readFileSync} from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";

import {compileString} from "sass";
import {describe, expect, it} from "vitest";

import {
	type Declaration,
	type Rgba,
	colourToken,
	contrast,
	declarations,
	luminance,
	normalise,
	over,
	parseColor,
	resolve,
	rootTokens,
} from "./helpers/css";

const packageRoot = path.resolve(
	path.dirname(fileURLToPath(import.meta.url)),
	"../../..",
);
const scssRoot = path.join(packageRoot, "src/scss");

function compile() {
	return compileString(
		`@use "variables" with ($ms3-iconPath: "icons/");\n@use "reset";\n@use "default";\n@use "themes/2022-03" as theme;\n`,
		{
			loadPaths: [scssRoot, path.join(packageRoot, "node_modules")],
			quietDeps: true,
		},
	).css;
}

const literal = /#[0-9a-f]{3,8}\b|\b(?:white|black)\b|\brgba?\(|\bhsla?\(/i;

function withoutVarFallbacks(value: string) {
	let previous;
	do {
		previous = value;
		value = value.replace(
			/var\((--[\w-]+)(?:,[^()]*(?:\([^()]*\))?[^()]*)?\)/g,
			"var($1)",
		);
	} while (value !== previous);
	return value;
}

/** Product declarations that still use colour literals once themed. */
function literalDeclarations(css: string) {
	return declarations(css).filter(
		({selector, property, value}) =>
			!property.startsWith("--") &&
			!selector.startsWith(".ol-") &&
			!selector.includes("ms3-hint") &&
			literal.test(withoutVarFallbacks(value)),
	);
}

// Exercise the published recipe itself, including its component-token overrides
// and text rules for portals outside `.ms3-wrapper`.
const readme = readFileSync(path.join(packageRoot, "README.md"), "utf8");
const darkHostCss = readme.match(
	/```css\n(@media \(prefers-color-scheme: dark\)[\s\S]*?)```/,
)![1]!;

describe("themed surfaces SCSS", () => {
	const themed = compile();
	const defaults = rootTokens(themed);

	// Kept on purpose: elevation shadows (dark on any surface), the white halos that
	// keep map-only marks visible on tiles, and near-transparent border placeholders
	// for transitions.
	const kept = (d: Declaration) =>
		d.property === "box-shadow" ||
		/^\.ms3-map-target|^\.ms3-map-point-menu__crosshair/.test(d.selector) ||
		/rgba\(255, 255, 255, 0\.01\)/.test(d.value);

	it("uses colour roles without setting host overrides", () => {
		expect(literalDeclarations(themed).filter((d) => !kept(d))).toEqual([]);
		expect(themed).not.toMatch(
			/--ms3-(?:map-control-background-color|color-scheme)\s*:/,
		);
	});

	it.each([
		[
			".ms3-list-pagination__page--disabled",
			"color",
			"rgba(99, 101, 103, 1)",
		],
		[".ms3-marked-point-coords", "color", "rgba(99, 101, 103, 1)"],
		[
			".ms3-search__reset-button::before",
			"background",
			"rgba(242, 242, 242, 1)",
		],
		[
			".ms3-query-input-with-label__reset-button",
			"background",
			"rgba(0, 0, 0, 0)",
		],
	] as const)(
		"resolves %s in the default theme",
		(selector, property, expected) => {
			const rule = declarations(themed).find(
				(d) => d.selector === selector && d.property === property,
			);
			expect(normalise(rule!.value, defaults)).toBe(expected);
		},
	);

	it("follows the host colour scheme without forcing one", () => {
		const wrapper = declarations(themed).filter(
			(d) => d.selector === ".ms3-wrapper",
		);
		// no fallback: unset `--ms3-color-scheme` inherits the host's `color-scheme`
		expect(wrapper).toContainEqual({
			selector: ".ms3-wrapper",
			property: "color-scheme",
			value: "var(--ms3-color-scheme)",
		});
		expect(declarations(themed)).toContainEqual({
			selector:
				":where(.ms3-wrapper) :where(button, input, select, textarea)",
			property: "color",
			value: "inherit",
		});
	});

	describe("with a dark host theme", () => {
		const tokens = {...defaults, ...rootTokens(darkHostCss)};
		const all = [...declarations(themed), ...declarations(darkHostCss)];
		const value = (selector: string, property: string) => {
			const found = all.filter(
				(d) =>
					(d.selector === selector ||
						d.selector.split(", ").includes(selector)) &&
					d.property === property,
			);
			expect(found, `${selector} { ${property} }`).not.toHaveLength(0);
			return found.at(-1)!.value;
		};
		const colour = (selector: string, property: string) =>
			parseColor(resolve(value(selector, property), tokens));
		const token = (name: string) =>
			parseColor(resolve(`var(${name})`, tokens));
		const text = colour(".ms3-wrapper", "color");
		const tiles = {light: parseColor("#f2efe9"), dark: parseColor("#000")};

		it("paints the former light surfaces dark", () => {
			for (const [selector, property] of [
				[".ms3-wrapper", "background"],
				[".ms3-tool-overlay", "background"],
				[".ms3-mini-legend", "background"],
				[
					".ms3-mini-legend select, .ms3-mini-legend button",
					"background",
				],
				[".ms3-link-share__button", "background"],
				[".ms3-query-input-with-label__input", "background"],
			] as const) {
				expect(
					luminance(colour(selector, property)),
					selector,
				).toBeLessThan(0.05);
			}
		});

		it("keeps text at 4.5:1 or more", () => {
			const attribution = resolve(
				value(".ms3-attribution", "background"),
				tokens,
			)
				.match(colourToken)!
				.map(parseColor);
			const pairs: [string, Rgba, Rgba][] = [
				[
					"attribution",
					colour(".ms3-attribution", "color"),
					over(attribution[0]!, attribution.at(-1)!),
				],
				[
					"list search input",
					colour(".ms3-query-input-with-label__input", "color"),
					colour(".ms3-query-input-with-label__input", "background"),
				],
				[
					"link share input",
					colour(".ms3-link-share__input", "color"),
					colour(".ms3-link-share__input", "background"),
				],
				[
					"marked point coordinates",
					colour(".ms3-marked-point-coords", "color"),
					token("--ms3-background-color"),
				],
				[
					"disabled page",
					colour(".ms3-list-pagination__page--disabled", "color"),
					token("--ms3-page-background-color"),
				],
				["wrapper text", text, colour(".ms3-wrapper", "background")],
				["panel text", text, token("--ms3-background-color")],
				[
					"place actions",
					colour(".ms3-place-actions", "color"),
					token("--ms3-background-color"),
				],
				[
					"outbound links",
					colour(".ms3-outbound-link", "color"),
					token("--ms3-background-color"),
				],
				[
					"portaled modal text",
					colour(".ms3-modal__inner", "color"),
					colour(".ms3-modal__inner", "background"),
				],
				[
					"portaled list options text",
					colour(".ms3-list-options__popover", "color"),
					colour(".ms3-list-options__popover", "background"),
				],
				[
					"text on offset",
					text,
					token("--ms3-background-color-offset"),
				],
				[
					"text on highlight",
					text,
					token("--ms3-background-highlight-color"),
				],
				[
					"muted text",
					token("--ms3-secondary-color"),
					token("--ms3-background-color"),
				],
				[
					"muted text on offset",
					token("--ms3-secondary-color"),
					token("--ms3-background-color-offset"),
				],
				[
					"links and retry",
					token("--ms3-theme-color-a"),
					token("--ms3-background-color"),
				],
				[
					"active text",
					token("--ms3-theme-color-b"),
					token("--ms3-background-highlight-color"),
				],
				[
					"filter button",
					token("--ms3-inverted-primary-color"),
					token("--ms3-tertiary-color"),
				],
				[
					"active filter button",
					token("--ms3-inverted-primary-color"),
					token("--ms3-primary-color"),
				],
				[
					"map tool action",
					token("--ms3-foreground-color"),
					token("--ms3-background-color"),
				],
			];
			for (const [name, fg, bg] of pairs) {
				expect(contrast(fg, bg), name).toBeGreaterThanOrEqual(4.5);
			}
		});

		it("keeps icons, focus rings and field borders at 3:1 or more", () => {
			const mapControl = colour(
				".ms3-map-overlay-combined-buttons",
				"background",
			);
			const pairs: [string, Rgba, Rgba][] = [
				[
					"focus ring",
					token("--ms3-primary-color"),
					token("--ms3-background-color"),
				],
				[
					"focus ring on highlight",
					token("--ms3-primary-color"),
					token("--ms3-background-highlight-color"),
				],
				[
					"point input focus ring",
					token("--ms3-focus-ring-color"),
					token("--ms3-background-color"),
				],
				// the same token draws the map focus ring on (untouched, light) tiles
				[
					"map focus ring on light tiles",
					token("--ms3-focus-ring-color"),
					tiles.light,
				],
				[
					"icon on panel",
					token("--ms3-theme-color-a"),
					token("--ms3-background-color"),
				],
				[
					"icon on map control over light tiles",
					token("--ms3-theme-color-a"),
					over(mapControl, tiles.light),
				],
				[
					"icon on map control over dark tiles",
					token("--ms3-theme-color-a"),
					over(mapControl, tiles.dark),
				],
				[
					"active icon",
					token("--ms3-theme-color-b"),
					token("--ms3-background-highlight-color"),
				],
				[
					"field border",
					parseColor(
						resolve(
							value(
								".ms3-query-input-with-label__input",
								"border",
							).replace(/^1px solid /, ""),
							tokens,
						),
					),
					token("--ms3-page-background-color"),
				],
				[
					"share icon",
					// the icon is drawn in `currentColor`
					colour(".ms3-link-share__button", "color"),
					colour(".ms3-link-share__button", "background"),
				],
			];
			for (const [name, fg, bg] of pairs) {
				expect(contrast(fg, bg), name).toBeGreaterThanOrEqual(3);
			}
		});
	});
});
