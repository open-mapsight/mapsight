import Feature from "ol/Feature";
import type Geometry from "ol/geom/Geometry";
import LineString from "ol/geom/LineString";
import Point from "ol/geom/Point";
import Polygon from "ol/geom/Polygon";
import type CircleStyle from "ol/style/Circle";

import {beforeAll, describe, expect, it} from "vitest";

import explainFeatureStyle, {
	type StyleExplanation,
} from "../src/js/explainFeatureStyle.ts";
import compile, {
	type StyleProvenance,
	analyzeMapsightVectorStyle,
} from "../src/js/index.ts";
import {loadStyleModule} from "./helpers/loadStyleModule.ts";
import {
	compileScssFixture,
	rangeOf,
	readScssFixture,
} from "./helpers/scssFixture.ts";

const main = readScssFixture("debugger.scss");
const symbols = readScssFixture("_symbols.scss");
const env = {style: "features"};

let provenance: StyleProvenance;
let css: string;

beforeAll(() => {
	const compiled = compileScssFixture();
	css = compiled.css;
	provenance = analyzeMapsightVectorStyle(css, {
		sourceMap: compiled.sourceMap,
	});
});

const point = (props: Record<string, unknown> = {}) =>
	new Feature({geometry: new Point([0, 0]), ...props});

const winner = (
	explanation: StyleExplanation,
	property: string,
	group = "default",
) =>
	explanation.winning.find(
		(d) => d.property === property && d.group === group,
	);

describe("explainFeatureStyle", () => {
	it("lists matched selectors in cascade order", () => {
		const explanation = explainFeatureStyle(
			point(),
			{selection: "select", env},
			provenance,
		);
		expect(explanation.style).toBe("features");
		expect(explanation.matched.map((m) => m.selector)).toEqual([
			"#features",
			"#features [state=select]",
			"#features [geometry|type=Point]",
			"#features [geometry|type=Point] [state=select]",
		]);
		expect(explanation.matched.map((m) => m.order)).toEqual([0, 1, 2, 3]);
		expect(explanation.skipped.map((s) => [s.selector, s.reason])).toEqual([
			["#features [state=highlight]", "condition-false"],
			["#features [cluster]", "condition-false"],
			["#features [cluster] .clusterLabel", "condition-false"],
		]);
	});

	it("applies unconditioned rules before conditional rules of the same branch", () => {
		const provenance = analyzeMapsightVectorStyle(
			"#s [x] { stroke-color: red; }\n#s { stroke-color: blue; }\n",
		);
		const explanation = explainFeatureStyle(
			{properties: {x: 1}, geometryType: "LineString"},
			{style: "s"},
			provenance,
		);
		expect(explanation.matched.map((m) => m.selector)).toEqual([
			"#s",
			"#s [x]",
		]);
		expect(winner(explanation, "stroke-color")?.evaluated).toBe("red");
	});

	it("reports the winning declaration per visual property with its SCSS range", () => {
		const explanation = explainFeatureStyle(
			point(),
			{selection: "select", env},
			provenance,
		);
		const fill = winner(explanation, "circle-fill-color");
		expect(fill).toMatchObject({
			category: "image",
			cssValue: "#e4572e",
			evaluated: "#e4572e",
			selector: "#features [geometry|type=Point] [state=select]",
			source: rangeOf(
				main,
				"circle-fill-color: $select;",
				"debugger.scss",
			),
		});
		expect(winner(explanation, "image-type")?.source).toEqual(
			rangeOf(symbols, "image-type: circle;", "_symbols.scss"),
		);
		expect(winner(explanation, "zIndex")).toMatchObject({
			category: "zIndex",
			evaluated: 20,
			source: rangeOf(main, "zIndex: 20;", "debugger.scss"),
		});
		expect(explanation.byCategory.stroke.map((d) => d.property)).toEqual([
			"stroke-width",
			"stroke-color",
		]);
		expect(explanation.byCategory.fill.map((d) => d.property)).toEqual([
			"fill-color",
		]);
		expect(explanation.byCategory.text).toEqual([]);
	});

	it("reports overridden declarations and what replaced them", () => {
		const explanation = explainFeatureStyle(
			point(),
			{selection: "select", env},
			provenance,
		);
		const overridden = explanation.overridden.map((d) => [
			d.property,
			d.selector,
			d.overriddenBy?.selector,
		]);
		expect(overridden).toEqual([
			["zIndex", "#features", "#features [state=select]"],
			["stroke-color", "#features", "#features [state=select]"],
			[
				"circle-fill-color",
				"#features [geometry|type=Point]",
				"#features [geometry|type=Point] [state=select]",
			],
		]);
		expect(explanation.overridden[0]?.overriddenBy?.source).toEqual(
			rangeOf(main, "zIndex: 20;", "debugger.scss"),
		);
	});

	it("lists style groups in the order the style function returns them", async () => {
		// The default group is created first, but its only winning declaration
		// comes from a conditional rule evaluated after the label group.
		const groupCss = [
			"#s { zIndex: 1; }",
			'#s .label { text-text: "x"; zIndex: 2; }',
			'#s [kind="a"] { zIndex: 3; }',
		].join("\n");
		const style = await loadStyleModule(compile(groupCss));
		const feature = new Feature({geometry: new Point([0, 0]), kind: "a"});
		const styles = style({style: "s"}, feature);
		const explanation = explainFeatureStyle(
			feature,
			{env: {style: "s"}},
			analyzeMapsightVectorStyle(groupCss),
		);

		expect(explanation.groups).toEqual(["default", "label"]);
		expect(styles.map((s) => s.getZIndex())).toEqual([3, 2]);
		expect(
			explanation.groups.map(
				(group) => winner(explanation, "zIndex", group)?.evaluated,
			),
		).toEqual([3, 2]);
	});

	it("explains style groups of clusters", () => {
		const cluster = point({cluster: true, clusterSize: 12, title: "x"});
		const explanation = explainFeatureStyle(cluster, {env}, provenance);
		expect(explanation.groups).toEqual(["default", "clusterLabel"]);
		expect(winner(explanation, "circle-radius")).toMatchObject({
			evaluated: 14,
			selector: "#features [cluster]",
		});
		expect(winner(explanation, "text-text", "clusterLabel")).toMatchObject({
			category: "text",
			evaluated: "12",
			source: rangeOf(main, "text: attr(clusterSize);", "debugger.scss"),
		});
		expect(explanation.properties).toEqual({
			cluster: true,
			clusterSize: 12,
		});
		expect(explanation.ignoredProperties).toEqual(["title"]);
	});

	it("uses the default branch for unknown styles like the runtime", () => {
		const explanation = explainFeatureStyle(
			point(),
			{style: "unknown"},
			provenance,
		);
		expect(explanation.requestedStyle).toBe("unknown");
		expect(explanation.style).toBe("default");
		expect(explanation.matched).toEqual([]);
	});

	it("lets the selection override the feature state and null clear it", () => {
		const selected = point({state: "select"});
		expect(explainFeatureStyle(selected, {env}, provenance).selection).toBe(
			"select",
		);
		const cleared = explainFeatureStyle(
			selected,
			{selection: null, env},
			provenance,
		);
		expect(cleared.selection).toBeNull();
		expect(cleared.matched.map((m) => m.selector)).not.toContain(
			"#features [state=select]",
		);
	});

	it("reports active warnings for invisible points", () => {
		const analysis = analyzeMapsightVectorStyle(
			css.replace("image-type: circle;", ""),
		);
		const explanation = explainFeatureStyle(point(), {env}, analysis);
		expect(explanation.warnings.map((w) => w.code)).toEqual([
			"missing-image-type",
		]);
		expect(explanation.warnings[0]?.properties).toContain("circle-radius");
		const line = explainFeatureStyle(
			new Feature(
				new LineString([
					[0, 0],
					[1, 1],
				]),
			),
			{env},
			analysis,
		);
		expect(line.warnings).toEqual([]);
	});

	it("does not warn about rules that do not apply to the feature", () => {
		const provenance = analyzeMapsightVectorStyle(
			"#s { stroke-color: red; }\n#s [cluster] .label { circle-radius: 5; }\n",
		);
		expect(provenance.diagnostics).toHaveLength(1);
		const explanation = explainFeatureStyle(
			point(),
			{style: "s"},
			provenance,
		);
		expect(explanation.warnings).toEqual([]);
	});

	it("accepts a bare selection state string", () => {
		const explanation = explainFeatureStyle(
			{properties: {}, geometryType: "Point"},
			"select",
			provenance,
		);
		expect(explanation.selection).toBe("select");
		expect(explanation.style).toBe("default");
	});

	it("reports image-type that does not apply to this feature", () => {
		const provenance = analyzeMapsightVectorStyle(
			"#s [big] { image-type: circle; }\n#s { circle-radius: 5; }\n",
			{sourceFile: "s.css"},
		);
		expect(provenance.diagnostics).toEqual([]);
		const explanation = explainFeatureStyle(
			{properties: {}, geometryType: "Point"},
			{style: "s"},
			provenance,
		);
		expect(explanation.warnings).toHaveLength(1);
		expect(explanation.warnings[0]).toMatchObject({
			code: "missing-image-type",
			properties: ["circle-radius"],
			source: {source: "s.css", start: {line: 2, column: 6}},
		});
		const big = explainFeatureStyle(
			{properties: {big: true}, geometryType: "Point"},
			{style: "s"},
			provenance,
		);
		expect(big.warnings).toEqual([]);
	});

	it("lists a rule once when two of its selectors match", async () => {
		const listCss =
			"#s, #s [x] { stroke-color: red; }\n#s { stroke-color: blue; }\n";
		const style = await loadStyleModule(compile(listCss));
		const provenance = analyzeMapsightVectorStyle(listCss);
		const line = new LineString([
			[0, 0],
			[1, 1],
		]);

		for (const [props, color, ruleIds, selectors] of [
			[{}, "blue", [0, 1], ["#s", "#s"]],
			[{x: 1}, "red", [1, 0], ["#s", "#s [x]"]],
		] as const) {
			const feature = new Feature({geometry: line, ...props});
			const explanation = explainFeatureStyle(
				feature,
				{style: "s"},
				provenance,
			);
			const [drawn] = style({style: "s"}, feature);
			expect(drawn?.getStroke()?.getColor()).toBe(color);
			expect(winner(explanation, "stroke-color")?.evaluated).toBe(color);
			expect(explanation.matched.map((m) => m.ruleId)).toEqual(ruleIds);
			expect(explanation.matched.map((m) => m.matchedSelector)).toEqual(
				selectors,
			);
			expect(explanation.skipped).toEqual([]);
		}
	});

	it("applies pseudo-class states like the style function", async () => {
		const stateCss =
			"#s { stroke-color: red; }\n#s :hover { stroke-color: blue; }\n";
		const style = await loadStyleModule(compile(stateCss));
		const line = new LineString([
			[0, 0],
			[1, 1],
		]);

		for (const [state, color] of [
			[null, "red"],
			["hover", "blue"],
			["select", "red"],
		] as const) {
			const feature = new Feature({geometry: line, state});
			const explanation = explainFeatureStyle(
				feature,
				{style: "s"},
				analyzeMapsightVectorStyle(stateCss),
			);
			const [drawn] = style({style: "s"}, feature);
			expect(drawn?.getStroke()?.getColor()).toBe(color);
			expect(winner(explanation, "stroke-color")?.evaluated).toBe(color);
		}
	});

	it("reports condition errors instead of throwing", () => {
		const provenance = analyzeMapsightVectorStyle(
			`#s [|js="props.missing.deep"] { stroke-color: red; }`,
		);
		const explanation = explainFeatureStyle({}, {style: "s"}, provenance);
		expect(explanation.skipped[0]).toMatchObject({
			reason: "condition-error",
		});
		expect(explanation.runtimeError).toBe(explanation.skipped[0]?.detail);
	});
});

describe("explainFeatureStyle parity with the generated style function", () => {
	const geometries: Record<string, () => Geometry> = {
		point: () => new Point([0, 0]),
		line: () =>
			new LineString([
				[0, 0],
				[10, 10],
			]),
		polygon: () =>
			new Polygon([
				[
					[0, 0],
					[10, 0],
					[10, 10],
					[0, 0],
				],
			]),
	};
	const variants = [{}, {cluster: true, clusterSize: 7}];
	const states = [null, "highlight", "select"];

	it.each(
		Object.keys(geometries).flatMap((geometry) =>
			variants.flatMap((props) =>
				states.map((state) => ({geometry, props, state})),
			),
		),
	)("$geometry $props $state", async ({geometry, props, state}) => {
		const style = await loadStyleModule(compile(css));
		const feature = new Feature({
			geometry: geometries[geometry]!(),
			...props,
		});
		if (state) {
			feature.set("state", state);
		}
		const styles = style(env, feature);
		const explanation = explainFeatureStyle(feature, {env}, provenance);

		expect(styles).toHaveLength(explanation.groups.length);
		const [main, label] = styles;
		const value = (property: string, group = "default") =>
			winner(explanation, property, group)?.evaluated;

		expect(main?.getZIndex()).toBe(value("zIndex"));
		expect(main?.getStroke()?.getColor()).toBe(value("stroke-color"));
		expect(main?.getStroke()?.getWidth()).toBe(value("stroke-width"));
		expect(main?.getFill()?.getColor()).toBe(value("fill-color"));

		const image = main?.getImage() as CircleStyle | null;
		if (value("image-type") === "circle") {
			expect(image?.getRadius()).toBe(value("circle-radius"));
			expect(image?.getFill()?.getColor()).toBe(
				value("circle-fill-color"),
			);
		} else {
			expect(image).toBeNull();
		}

		if (explanation.groups.includes("clusterLabel")) {
			expect(label?.getText()?.getText()).toBe(
				value("text-text", "clusterLabel"),
			);
			expect(label?.getZIndex()).toBe(value("zIndex", "clusterLabel"));
		}
	});
});
