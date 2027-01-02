import {readFileSync} from "node:fs";

import {describe, expect, it, vi} from "vitest";

import findSourceWarnings from "../src/js/findSourceWarnings.ts";
import {STYLE_PROPERTIES} from "../src/js/helpers/styleProperties.ts";
import compile from "../src/js/index.ts";

describe("style sheets without mistakes", () => {
	it.each([
		`#places { image-type: circle; circle-radius: 6; circle-stroke: none; }`,
		`#places [state="highlight"], #places [state="select"] { circle-radius: 9; cursor: pointer; }`,
		`#places .label :selected { text-text: attr(name); text-font: bold 13px "Open Sans", sans-serif; }`,
		`#places :not([state="select"]) [env|isActive] { zIndex: 5; }`,
		`#places [geometry|type="Point"] [|js="env.zoom >= 16 && props.a.b === 'c'"] { display: none; }`,
		`#places [prop|a.b="x > y"] { icon { src: "a.png?b=1,2"; anchorX: 0.5; } }`,
		`* { stroke-color: rgba(1, 2, 3, 0.5); stroke-lineDash: 5, 15; stroke-width: calc(env.zoom / 2); }`,
		`@charset "utf-8"; * { --brand: red; fill: none; }`,
		`* { text-font: 13px/1.5 Arial; fill-color: hsl(200 50% 40% / 50%); }`,
	])("gives no warning for %s", (css) => {
		expect(findSourceWarnings(css)).toEqual([]);
	});

	it("does not report syntax errors when dynamic compilation is disabled", () => {
		vi.stubGlobal(
			"Function",
			class {
				constructor() {
					throw new EvalError("disabled");
				}
			},
		);
		try {
			expect(
				findSourceWarnings(
					"#places { stroke-width: calc(env.zoom / 2); }",
				),
			).toEqual([]);
		} finally {
			vi.unstubAllGlobals();
		}
	});

	it("knows every property of the editor metadata", () => {
		const documented = JSON.parse(
			readFileSync(
				new URL(
					"../src/data/custom-css-properties.json",
					import.meta.url,
				),
				"utf8",
			),
		) as {name: string}[];
		expect(
			documented
				.map(({name}) => name)
				.filter((name) => !STYLE_PROPERTIES.has(name)),
		).toEqual([]);
	});
});

describe("selectors that never match", () => {
	it.each([
		[`#places[state="select"]`, `#places [state="select"]`],
		[`#places.label`, `#places .label`],
		[`#places:selected`, `#places :selected`],
		[`#places [name^="a"]`, `"=" is the only operator`],
		[`#places [zoom>5]`, `"=" is the only operator`],
		[`#places [name="a" i]`, "flags are not supported"],
		[`#places :not([a=1] [b=2])`, "a single attribute"],
		[`#places > .label`, `">" is ignored`],
		[`#places #roads`, "Only the first style counts, so #roads"],
		[`#places .a .b`, "Only the first group counts, so .b"],
		[`#places :a :b`, "Only the first state counts, so :b"],
		[`#places [|js="env.zoom >"]`, "valid JavaScript expression"],
	])("explains %s", (selector, message) => {
		const warnings = findSourceWarnings(`${selector} { zIndex: 1; }`);
		expect(warnings).toHaveLength(1);
		expect(warnings[0]).toContain(message);
		expect(warnings[0]?.startsWith(`${selector}: `)).toBe(true);
	});
});

describe("dropped rules", () => {
	it("warns about at-rules", () => {
		expect(
			findSourceWarnings("@media print { #places { zIndex: 1; } }"),
		).toEqual(["@media is not supported, so its content is dropped."]);
	});

	it("warns about nested rules", () => {
		const [warning] = findSourceWarnings(
			`#places { &:selected { zIndex: 1; } }`,
		);
		expect(warning).toContain(`The nested rule "&:selected" is dropped`);
	});
});

describe("declarations without the intended effect", () => {
	it.each([
		["icon: circle", `Did you mean "image-type: circle"?`],
		["fill: red", "The value can only be none or unset."],
		["zIndex: 1 !important", "!important has no effect"],
		["text-text: attr(name, none)", "attr() has no fallback value"],
		["fill-color: var(--brand)", "Use a Sass variable"],
		["stroke-width: calc(2px + 1px)", "not compile to valid JavaScript"],
		["fill-color: darken(#06c, 10%)", "Sass 2 has no darken() function"],
		["fill-color: fade-out(#06c, 0.5)", "Use color.adjust()"],
		["circle-radius: calc(red(tomato) + 1)", "Sass 2 has no red()"],
		["circle-radius: 9px / 2", "Use math.div()"],
		["text-align: center", `Did you mean "text-textAlign"?`],
		["z-index: 1", `Did you mean "zIndex"?`],
		["anchorX: 1", `Did you mean "icon-anchorX"?`],
		["foo: 1", `The property "foo" is unknown and has no effect.`],
	])("explains %s", (declaration, message) => {
		const warnings = findSourceWarnings(`#places { ${declaration}; }`);
		expect(warnings).toHaveLength(1);
		expect(warnings[0]).toContain(message);
	});

	it.each([
		["red", "rgb"],
		["green", "rgb"],
		["blue", "rgb"],
		["hue", "hsl"],
		["saturation", "hsl"],
		["lightness", "hsl"],
		["whiteness", "hwb"],
		["blackness", "hwb"],
	])("reads the %s channel in the right color space", (name, space) => {
		const [warning] = findSourceWarnings(
			`#places { circle-radius: ${name}(#f00); }`,
		);
		expect(warning).toContain(
			`color.channel($color, "${name}", $space: ${space})`,
		);
	});

	it.each(["alpha", "opacity"])("reads %s as the alpha channel", (name) => {
		const [warning] = findSourceWarnings(
			`#places { circle-radius: ${name}(#f00); }`,
		);
		expect(warning).toContain('color.channel($color, "alpha")');
	});

	it("suggests the module function for an unevaluated IE hex string", () => {
		const [warning] = findSourceWarnings(
			"#places { fill-color: ie-hex-str(#f00); }",
		);
		expect(warning).toContain("Use color.ie-hex-str()");
	});

	it.each([
		'"Use darken(#06c, 10%)"',
		"'Use red(#f00)'",
		String.raw`"Use \"blue\" or blue(#fff)"`,
	])("ignores function names in the label %s", (label) => {
		expect(findSourceWarnings(`#places { text-text: ${label}; }`)).toEqual(
			[],
		);
	});

	it("still detects a call following quoted text", () => {
		const [warning] = findSourceWarnings(
			`#places { text-text: "Use darken(#06c, 10%)" red(#f00); }`,
		);
		expect(warning).toContain("Sass 2 has no red()");
	});

	it("warns when a shorthand replaces a longer property", () => {
		expect(
			findSourceWarnings("#places { fill: none; fill-color: red; }"),
		).toEqual([
			`#places: "fill-color" has no effect, because the same rule sets "fill".`,
		]);
	});

	it("reports an unknown property once per style sheet", () => {
		expect(
			findSourceWarnings("#a { foo: 1; } #b { foo: 2; } #c { bar: 3; }"),
		).toHaveLength(2);
	});
});

it("passes the warnings to onWarning without changing the output", () => {
	const css = `#places[state="select"] { zIndex: 1; }`;
	const warnings: string[] = [];
	expect(compile(css, {onWarning: (text) => warnings.push(text)})).toBe(
		compile(css),
	);
	expect(warnings).toEqual(findSourceWarnings(css));
});
