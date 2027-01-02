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
	parseColor,
	resolve,
	rootTokens,
} from "./helpers/css";

const packageRoot = path.resolve(
	path.dirname(fileURLToPath(import.meta.url)),
	"../../..",
);
const scssRoot = path.join(packageRoot, "src/scss");

function compile(flags: Record<string, boolean> = {}) {
	const vars = [
		`$ms3-iconPath: "icons/"`,
		...Object.entries(flags).map(
			([name, on]) => `$ms3-future-v8-${name}: ${on}`,
		),
	];
	return compileString(
		`@use "variables" with (\n\t${vars.join(",\n\t")}\n);\n@use "reset";\n@use "default";\n@use "themes/2022-03" as theme;\n`,
		{
			loadPaths: [scssRoot, path.join(packageRoot, "node_modules")],
			quietDeps: true,
		},
	).css;
}

/** Declarations of a selector, also from selector lists that include it. */
function finder(list: Declaration[]) {
	return (selector: string, property: string) =>
		list.filter(
			(d) =>
				d.property === property &&
				(d.selector === selector ||
					d.selector.split(", ").includes(selector)),
		);
}

const legacy = compile();
const unified = compile({unifiedSurfaces: true});
const legacyDeclarations = declarations(legacy);
const unifiedDeclarations = declarations(unified);
const inLegacy = finder(legacyDeclarations);
const inUnified = finder(unifiedDeclarations);

/** The last value a selector sets for a property (later rules win). */
function last(
	find: ReturnType<typeof finder>,
	selector: string,
	property: string,
) {
	const found = find(selector, property);
	expect(found.length, `${selector} { ${property} }`).toBeGreaterThan(0);
	return found.at(-1)!.value;
}

// The existing overlays that take the shared primitives with the flag.
const surfaces = [
	".ms3-tool-overlay",
	".ms3-modal__inner",
	".ms3-native-dialog:where(:not(.ms3-native-dialog--full-screen))",
	".ms3-popover-dialog",
	".ms3-layer-switcher-overlay .ms3-layer-switcher-container",
	".ms3-search-overlay .ms3-search__output",
	".ms3-filter-toggle-control__panel",
	".ms3-list-options__popover",
	".ms3-map-point-menu",
	".ms3-point-input-controls",
	".ms3-surface",
];

const tooltips = [
	".ms3-tooltip__inner",
	".ms3-control-tooltip",
	".ms3-surface--tooltip",
];

// Buttons, rows and fields on surfaces, with the selector that sets their size.
const buttons: [string, string][] = [
	[".ms3-button--primary", ".ms3-button--primary"],
	[".ms3-button--secondary", ".ms3-button--secondary"],
	[".ms3-button--quiet", ".ms3-button--quiet"],
	[".ms3-button--icon", ".ms3-button--icon"],
	[".ms3-button--close", ".ms3-button--close"],
	[".ms3-dialog-close-button", ".ms3-dialog-close-button"],
	[
		".ms3-feature-selection-info__close-button",
		".ms3-feature-selection-info__close-button",
	],
	[".ms3-map-tool-action", ".ms3-map-tool-action"],
	[".ms3-map-tool-action--secondary", ".ms3-map-tool-action"],
	[".ms3-link-share__button", ".ms3-link-share__button"],
	[
		".ms3-point-input-controls__confirm",
		".ms3-point-input-controls__confirm",
	],
	[".ms3-point-input-controls__help", ".ms3-point-input-controls__help"],
	[".ms3-list-options__reset", ".ms3-list-options__reset"],
	[".ms3-place-actions__copy", ".ms3-place-actions__copy"],
	[".ms3-layer-switcher__button", ".ms3-layer-switcher__button"],
	[
		".ms3-layer-switcher__entry__text-button",
		".ms3-layer-switcher__entry__text-button",
	],
	[
		".ms3-tool-overlay__keyboard-help-trigger",
		".ms3-tool-overlay__keyboard-help-trigger",
	],
	[".ms3-features-sorting select", ".ms3-features-sorting select"],
	[".ms3-list-options__select", ".ms3-list-options__select"],
	[".ms3-link-share__input", ".ms3-link-share__input"],
];

// Elements flush with the edge of a container that may clip its overflow.
const flush = [
	".ms3-button--close:focus-visible",
	".ms3-dialog-close-button:focus-visible",
	".ms3-feature-selection-info__close-button:focus-visible",
	".ms3-surface__menu-item:focus-visible",
	".ms3-map-point-menu__item:focus-visible",
	".ms3-place-actions__navigate-target:focus-visible",
];

describe("shared surface and button primitives", () => {
	it("leaves existing overlays alone unless the host opts in", () => {
		expect(compile({unifiedSurfaces: false})).toBe(legacy);
		expect(
			last(inLegacy, ".ms3-dialog-close-button", "background"),
		).toMatch(/reset\.svg/);
		expect(last(inLegacy, ".ms3-dialog-close-button", "width")).toBe(
			"42px",
		);
		expect(inLegacy(".ms3-tool-overlay", "border")).toEqual([]);
	});

	it("keeps corner close buttons above the positioned surface header", () => {
		// The header is `position: relative`; in the tool overlay it follows the close button in
		// the markup and would otherwise take its clicks.
		expect(last(inUnified, ".ms3-tool-overlay__header", "position")).toBe(
			"relative",
		);
		for (const close of [
			".ms3-dialog-close-button",
			".ms3-surface__close",
		]) {
			expect(last(inUnified, close, "position")).toBe("absolute");
			expect(Number(last(inUnified, close, "z-index"))).toBeGreaterThan(
				0,
			);
		}
	});

	it("centres NativeDialog without outranking the host's classes", () => {
		// NativeDialog is styled by the host through `className`: one class of specificity.
		const dialog =
			".ms3-native-dialog:where(:not(.ms3-native-dialog--full-screen))";
		expect(last(inUnified, dialog, "margin")).toBe("auto");
		expect(
			unifiedDeclarations.filter(
				({selector}) =>
					selector.startsWith(".ms3-native-dialog:not(") ||
					selector.startsWith(
						".ms3-native-dialog:not(.ms3-native-dialog--full-screen) ",
					),
			),
		).toEqual([]);
	});

	it("styles `.ms3-button` only through a variant modifier", () => {
		// Existing elements carry the bare class (list toggle, feature details close).
		for (const css of [legacyDeclarations, unifiedDeclarations]) {
			expect(
				css.filter(({selector}) =>
					selector
						.split(",")
						.some((part) => /\.ms3-button(?![-_\w])/.test(part)),
				),
			).toEqual([]);
		}
	});

	it("emits the independent tokens with today's values", () => {
		const tokens = rootTokens(legacy);
		expect(tokens).toMatchObject({
			"--ms3-focus-ring-color": "#005fcc",
			"--ms3-focus-ring-width": "3px",
			"--ms3-focus-ring-offset": "2px",
			"--ms3-surface-shadow": "5px 5px 10px rgba(0, 0, 0, 0.5)",
		});
	});

	it("draws every opted-in surface from the surface tokens", () => {
		for (const selector of surfaces) {
			expect(last(inUnified, selector, "border"), selector).toMatch(
				/^var\(--ms3-surface-border, /,
			);
			expect(
				last(inUnified, selector, "border-radius"),
				selector,
			).toMatch(/^var\(--ms3-surface-radius, /);
			expect(last(inUnified, selector, "box-shadow"), selector).toMatch(
				/^var\(--ms3-surface-shadow, /,
			);
		}
		for (const selector of tooltips) {
			expect(last(inUnified, selector, "background"), selector).toMatch(
				/^var\(--ms3-tooltip-background-color, /,
			);
		}
		expect(last(inUnified, ".ms3-app-overlay", "background-color")).toMatch(
			/^var\(--ms3-background-color-app-overlay, /,
		);
	});

	it("draws the close × in the text colour without an icon file", () => {
		for (const selector of [
			".ms3-dialog-close-button::before",
			".ms3-feature-selection-info__close-button::before",
		]) {
			expect(last(inUnified, selector, "mask"), selector).toMatch(
				/^url\("data:image\/svg\+xml/,
			);
			// (forced-colors mode names `ButtonText` in a later rule)
			expect(inUnified(selector, "background")[0]?.value, selector).toBe(
				"currentColor",
			);
		}
		expect(
			unifiedDeclarations.filter(
				({selector, value}) =>
					/close-button/.test(selector) && /\.svg/.test(value),
			),
		).toEqual([]);
		expect(
			inUnified(
				".ms3-feature-selection-info__close-button::after",
				"content",
			),
		).toEqual([]);
	});

	it("uses the focus ring tokens and draws flush rings inside", () => {
		const rings = unifiedDeclarations.filter(
			({selector, property}) =>
				property === "outline" &&
				/:focus-visible|\[data-focus-visible\]|\.ms3-skip-link:focus/.test(
					selector,
				),
		);
		expect(rings.length).toBeGreaterThan(15);
		const own = (d: Declaration) =>
			// the attribution mark keeps its own 2 px ring; the map draws its ring on `::before`
			!d.selector.startsWith(".ms3-logo") && d.value !== "none";
		for (const ring of rings.filter(own)) {
			expect(ring.value, ring.selector).toMatch(
				/^var\(--ms3-focus-ring-width, 3px\) solid var\(--ms3-focus-ring-color, #005fcc\)$/,
			);
		}
		for (const selector of flush) {
			expect(last(inUnified, selector, "outline-offset"), selector).toBe(
				"calc(-1 * var(--ms3-focus-ring-width, 3px))",
			);
		}
		// Already inside in the default look, too.
		expect(
			last(
				inLegacy,
				".ms3-dialog-close-button:focus-visible",
				"outline-offset",
			),
		).toBe("calc(-1 * var(--ms3-focus-ring-width, 3px))");
	});

	it("does not fade the focus ring of a focused disabled tool action", () => {
		const focused =
			".ms3-map-tool-action[aria-disabled=true]:focus-visible";
		expect(last(inLegacy, focused, "opacity")).toBe("1");
		// still looks disabled: the colours fade instead
		expect(last(inLegacy, focused, "color")).toMatch(/color-mix/);
		expect(last(inLegacy, focused, "border-color")).toMatch(/color-mix/);
	});

	it("fades disabled buttons without fading their focus ring", () => {
		// `aria-disabled` buttons stay focusable; `opacity` would fade the ring with them.
		for (const [button] of buttons) {
			for (const state of [":disabled", "[aria-disabled=true]"]) {
				expect(
					inUnified(`${button}${state}`, "opacity"),
					button,
				).toEqual([]);
			}
		}
		expect(
			last(
				inUnified,
				".ms3-button--primary[aria-disabled=true]",
				"background",
			),
		).toMatch(/color-mix/);
	});

	it("keeps every button target at 36 px or more", () => {
		const px = (value: string) => parseFloat(value);
		for (const [button, sizing] of buttons) {
			const height = [
				...inUnified(sizing, "min-height"),
				...inUnified(sizing, "height"),
			].map((d) => px(d.value));
			expect(Math.max(...height), button).toBeGreaterThanOrEqual(36);
		}
	});

	describe.each([
		["default tokens", {}],
		["the README's dark host theme", darkTheme()],
	])("contrast with %s", (_, overrides: Record<string, string>) => {
		const tokens = {...rootTokens(legacy), ...overrides};
		const colour = (selector: string, property: string) => {
			const value = resolve(last(inUnified, selector, property), tokens);
			return parseColor(value.match(colourToken)!.at(-1)!);
		};
		const surface = parseColor(
			resolve("var(--ms3-background-color)", tokens),
		);
		const hover = parseColor(
			resolve("var(--ms3-background-highlight-color)", tokens),
		);
		const text = parseColor(resolve("var(--ms3-primary-color)", tokens));
		const ring = parseColor(resolve("var(--ms3-focus-ring-color)", tokens));
		const hovered = ":hover:not(:disabled, [aria-disabled=true])";

		it("keeps button and menu text at 4.5:1 or more, hovered too", () => {
			const pairs: [string, Rgba, Rgba][] = [
				[
					"primary",
					colour(".ms3-button--primary", "color"),
					colour(".ms3-button--primary", "background"),
				],
				[
					"primary hovered",
					colour(".ms3-button--primary", "color"),
					colour(`.ms3-button--primary${hovered}`, "background"),
				],
				["secondary", text, surface],
				[
					"secondary, quiet, icon, close and menu rows hovered",
					text,
					hover,
				],
				[
					"tooltip",
					colour(".ms3-surface--tooltip", "color"),
					colour(".ms3-surface--tooltip", "background"),
				],
			];
			for (const [name, fg, bg] of pairs) {
				expect(contrast(fg, bg), name).toBeGreaterThanOrEqual(4.5);
			}
		});

		it("keeps control boundaries and the focus ring at 3:1 or more, hovered too", () => {
			const border = colour(".ms3-button--secondary", "border-color");
			const pairs: [string, Rgba, Rgba][] = [
				["control border on the surface", border, surface],
				["control border on the hover background", border, hover],
				["focus ring on the surface", ring, surface],
				[
					"focus ring inside a hovered row or close button",
					ring,
					hover,
				],
			];
			for (const [name, fg, bg] of pairs) {
				expect(contrast(fg, bg), name).toBeGreaterThanOrEqual(3);
			}
		});
	});
});

/** `:root` overrides of the dark host theme sample in the README. */
function darkTheme(): Record<string, string> {
	const readme = readFileSync(path.join(packageRoot, "README.md"), "utf8");
	const css = readme.match(
		/```css\n(@media \(prefers-color-scheme: dark\)[\s\S]*?)```/,
	)![1]!;
	const root = css.match(/:root \{([\s\S]*?)\}/)![1]!;
	return Object.fromEntries(
		[...root.matchAll(/(--ms3-[\w-]+):\s*([^;]+);/g)].map(
			([, name, value]) => [name!, value!.trim()],
		),
	);
}
