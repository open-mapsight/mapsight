import {describe, expect, it} from "vitest";

import {compileStyleDeclarations} from "../src/js/index.ts";

type Input = {x?: number; y?: number; state?: string; style: string};
type Result = {default?: Record<string, {color?: {value?: string}}>};

/** Resolved colour per property, for example `{fill: "red"}`. */
function compile(css: string) {
	const source = compileStyleDeclarations(css);
	// eslint-disable-next-line @typescript-eslint/no-implied-eval, @typescript-eslint/no-unsafe-call -- evaluate our own compiler output
	const declarations = new Function(
		source.replace("export default", "return"),
	)() as (
		env: object,
		props: object,
		geometryType: string,
		style: string,
	) => Result;
	return ({style, ...props}: Input) =>
		Object.fromEntries(
			Object.entries(
				declarations({}, props, "Point", style).default ?? {},
			).map(([property, {color}]) => [property, color?.value]),
		);
}

describe("selector lists", () => {
	it("does not leak a later rule into the other styles of a list", () => {
		const style = compile(
			"#a, #b {fill-color: red} #b {fill-color: blue; stroke-color: blue}",
		);

		expect(style({style: "a"})).toEqual({fill: "red"});
		expect(style({style: "b"})).toEqual({fill: "blue", stroke: "blue"});
	});

	it("keeps the unconditional selector of a list with conditions", () => {
		const style = compile("#a, #a [x=1] {fill-color: red}");

		expect(style({style: "a", x: 1})).toEqual({fill: "red"});
		expect(style({style: "a", x: 2})).toEqual({fill: "red"});
	});
});

const CHECKS: Array<[string, (input: Input) => boolean]> = [
	["[x=1]", ({x}) => x === 1],
	[":not([x=1])", ({x}) => x !== 1],
	["[y]", ({y}) => Boolean(y)],
	[":not([y])", ({y}) => !y],
];
const COLORS = ["red", "green", "blue", "black"];

/** Random but repeatable: the same seed gives the same style sheet. */
function createRandom(seed: number) {
	let state = seed;
	const random = () => {
		state = (state * 1664525 + 1013904223) >>> 0;
		return (state >>> 8) / 2 ** 24;
	};
	return {
		chance: (probability: number) => random() < probability,
		pick: <T>(items: readonly T[]) =>
			items[Math.floor(random() * items.length)]!,
	};
}

function createRules({chance, pick}: ReturnType<typeof createRandom>) {
	return Array.from({length: pick([1, 2, 3, 4, 5])}, () => ({
		selectors: Array.from({length: pick([1, 1, 2, 3])}, () => {
			const style = chance(0.6) ? pick(["a", "b"]) : undefined;
			const state = chance(0.2) ? "hover" : undefined;
			const checks = Array.from({length: pick([0, 0, 1, 2])}, () =>
				pick(CHECKS),
			);
			const parts = [
				...(style ? [`#${style}`] : []),
				...(state ? [`:${state}`] : []),
				...checks.map(([text]) => text),
			];
			return {style, state, checks, text: parts.join(" ") || "*"};
		}),
		property: pick(["fill", "stroke"]),
		color: pick(COLORS),
	}));
}

/**
 * The cascade in plain terms. Later entries win: a style name beats none, then
 * a pseudo-state beats none, then a condition beats none, then source order.
 */
function resolve(rules: ReturnType<typeof createRules>, input: Input) {
	const matches = rules.flatMap(({selectors, property, color}, order) =>
		selectors
			.filter(
				({style, state, checks}) =>
					(!style || style === input.style) &&
					(!state || state === input.state) &&
					checks.every(([, matches]) => matches(input)),
			)
			.map(({style, state, checks}) => ({
				rank: [style, state, checks.length].map((part) =>
					part ? 1 : 0,
				),
				order,
				property,
				color,
			})),
	);
	matches.sort(
		(a, b) =>
			a.rank
				.map((part, index) => part - b.rank[index]!)
				.find((difference) => difference !== 0) ?? a.order - b.order,
	);
	return Object.fromEntries(
		matches.map(({property, color}) => [property, color]),
	);
}

it("resolves random style sheets like the documented cascade", () => {
	for (let seed = 1; seed <= 200; seed++) {
		const random = createRandom(seed);
		const rules = createRules(random);
		const css = rules
			.map(
				({selectors, property, color}) =>
					`${selectors.map(({text}) => text).join(", ")} {${property}-color: ${color}}`,
			)
			.join("\n");
		const style = compile(css);
		for (let run = 0; run < 8; run++) {
			const input: Input = {
				x: random.pick([undefined, 1, 2]),
				y: random.pick([undefined, 0, 1]),
				state: random.pick([undefined, "hover"]),
				style: random.pick(["a", "b", "other"]),
			};
			expect(style(input), `${css}\n${JSON.stringify(input)}`).toEqual(
				resolve(rules, input),
			);
		}
	}
});
