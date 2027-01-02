import {mkdtemp, rm, writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {pathToFileURL} from "node:url";

import {validateStyleMin} from "@maplibre/maplibre-gl-style-spec";
import type {RenderLayer} from "@mapsight/ui-headless";
import {interactiveFeatures} from "@mapsight/ui-headless/config/map/layers";
import {compileStyleDeclarations} from "@mapsight/vector-style-compiler";
import type {FeatureCollection} from "geojson";
import {afterEach, expect, it, vi} from "vitest";

import {
	type LayerGroup,
	type StyleDeclarations,
	createSceneBuilder,
} from "./index";

afterEach(() => {
	vi.unstubAllEnvs();
	vi.restoreAllMocks();
});

async function compile(css: string): Promise<StyleDeclarations> {
	const js = compileStyleDeclarations(css);
	expect(js).not.toMatch(/\bimport\b|\bol\//);
	expect(js.startsWith("// @ts-nocheck\n")).toBe(true);
	const dir = await mkdtemp(join(tmpdir(), "mapsight-css-"));
	try {
		const file = join(dir, "style.mjs");
		await writeFile(file, js);
		const module = (await import(pathToFileURL(file).href)) as {
			default: StyleDeclarations;
		};
		return module.default;
	} finally {
		await rm(dir, {recursive: true, force: true});
	}
}
function valid(group: LayerGroup) {
	const errors = validateStyleMin({
		version: 8,
		sources: {[group.id]: group.source},
		glyphs: "https://fonts.example.invalid/{fontstack}/{range}.pbf",
		layers: group.layers,
	});
	expect(errors.map((error) => error.message)).toEqual([]);
	if (group.source.type !== "geojson") throw Error("missing GeoJSON");
	return group.source.data as FeatureCollection;
}
const layer: RenderLayer = {
	id: "sites",
	definition: interactiveFeatures(
		"sites",
		true,
		{},
		{style: "places", theme: {color: "#456"}},
	),
	features: [
		{
			type: "Feature",
			id: "a",
			properties: {label: {name: "Park"}},
			geometry: {type: "Point", coordinates: [0, 0]},
		},
		{
			type: "Feature",
			id: "b",
			properties: {width: 4},
			geometry: {
				type: "LineString",
				coordinates: [
					[0, 0],
					[1, 1],
				],
			},
		},
		{
			type: "Feature",
			id: "c",
			properties: {},
			geometry: {
				type: "Polygon",
				coordinates: [
					[
						[0, 0],
						[1, 1],
						[0, 1],
						[0, 0],
					],
				],
			},
		},
	],
};

it("imports the compiler output and converts named styles, zoom, attribute paths, groups and state", async () => {
	const declarations = vi.fn(
		await compile(`
		#places [geometry|type="Point"] { image-type:circle; circle-radius:calc(env.zoom + 1); circle-fill-color:attr(--env-theme-color); }
		#places .tag [label-name] { text-text:replace("a","e",attr(label-name)); text-font:14px sans-serif; text-offsetY:14; zIndex:3; }
		#places [geometry|type="LineString"] { stroke-width:attr(width); stroke-color:green; stroke-widthOffset:1; stroke-lineDash:10 5; }
		#places [geometry|type="Polygon"] {fill-color:blue; fill-opacity:0.4;}
		#places :select { circle-fill-color:red; }
		#places .badge [state="select"] { image-type:circle; circle-radius:2; circle-fill-color:black; }
	`),
	);
	const build = createSceneBuilder({vectorStyle: {declarations}});
	const regular = build([layer], 8).groups[0]!;
	const base = valid(regular);
	// Fills stay below outlines with the same zIndex, as in OpenLayers.
	expect(regular.layers.map((l) => l.type)).toEqual([
		"fill",
		"line",
		"circle",
		"symbol",
	]);
	expect(Object.values(base.features[0]!.properties!)).toEqual(
		expect.arrayContaining(["#456", 9, "Perk"]),
	);
	expect(Object.values(base.features[1]!.properties!)).toContain(5);
	expect(Object.values(base.features[2]!.properties!)).toContain(0.4);
	expect(regular.layers[1]?.paint).toMatchObject({"line-dasharray": [2, 1]});
	expect(regular.layers[1]?.layout).toMatchObject({
		"line-cap": "round",
		"line-join": "round",
	});
	expect(regular.layers[3]?.layout).toMatchObject({"text-max-width": 1000});
	const active = build(
		[
			{
				...layer,
				selections: {
					select: {features: ["a"]},
					highlight: {features: ["a"]},
				},
			},
		],
		8,
	).groups[0]!;
	expect(valid(active)).toBe(base);
	expect(declarations).toHaveBeenCalledTimes(4);
	expect(active.layers).toHaveLength(5);
	expect(
		JSON.stringify(active.layers.find((l) => l.type === "circle")?.paint),
	).toContain("red");
	expect(layer.features?.[0]?.properties).toEqual({label: {name: "Park"}});
	const zoomed = valid(build([layer], 9).groups[0]!);
	expect(Object.values(zoomed.features[0]!.properties!)).toContain(10);
});
it("resolves sprite sheets through host image names and keeps cluster layers", async () => {
	const iconName = vi.fn(() => "park");
	const declarations = await compile(`
		#places {image-type:icon;icon-src:"sprite.png";icon-sizeX:32;icon-sizeY:32;icon-offsetX:16;icon-scale:0.5;icon-anchorX:4px;icon-anchorY:1;}
		#places [state="select"] {display:none;}
	`);
	const build = createSceneBuilder({vectorStyle: {declarations, iconName}});
	const clustered = {
		...layer,
		definition: interactiveFeatures("sites", true, {}, "places", {
			clusterFeatures: true,
		}),
	};
	const regular = build([clustered]).groups[0]!;
	const data = valid(regular);
	expect(iconName).toHaveBeenCalledWith("sprite.png", {
		x: 16,
		y: 0,
		width: 32,
		height: 32,
	});
	expect(Object.values(data.features[0]!.properties!)).toContain("park");
	expect(regular.layers[0]?.layout).toMatchObject({"icon-offset": [12, -16]});
	expect(regular.layers.at(-1)?.id).toBe("mapsight:sites:cluster");
	const hidden = build([
		{...clustered, selections: {select: {features: ["a"]}}},
	]).groups[0]!;
	expect(valid(hidden)).toBe(data);
	expect(hidden.layers[0]?.filter).not.toEqual(regular.layers[0]?.filter);
});

it("preserves RGB and raises paint alpha after applying stylesheet opacity", async () => {
	const declarations = await compile(`
		#places {fill-color:rgba(10,20,30,0);fill-minOpacity:0.4;stroke-color:rgba(5,6,7,0.5);stroke-opacity:0.2;stroke-minOpacity:0.3;}
	`);
	const item = createSceneBuilder({vectorStyle: {declarations}})([layer])
		.groups[0]!;
	const polygon = valid(item).features[2]!;
	expect(Object.values(polygon.properties!)).toEqual(
		expect.arrayContaining(["rgb(10,20,30)", 0.4, "rgb(5,6,7)", 0.3]),
	);
});

it("tracks fractional resolution and viewport changes while retaining the rounded zoom", async () => {
	const declarations = vi.fn(
		await compile(`
		#places { image-type:circle; circle-radius:calc(attr(accuracy) / attr(--env-resolution)); }
	`),
	);
	const accuracy = {
		...layer,
		features: [{...layer.features![0]!, properties: {accuracy: 120}}],
	};
	const view = {
		zoom: 10,
		resolution: 12,
		rotation: 0.5,
		size: [640, 480] as [number, number],
	};
	const build = createSceneBuilder({vectorStyle: {declarations}});
	const regular = valid(build([accuracy], view).groups[0]!);
	expect(Object.values(regular.features[0]!.properties!)).toContain(10);
	expect(declarations.mock.calls[0]?.[0]).toMatchObject(view);
	expect(
		valid(build([accuracy], {...view, size: [640, 480]}).groups[0]!),
	).toBe(regular);
	const changed = valid(
		build([accuracy], {...view, resolution: 10}).groups[0]!,
	);
	expect(Object.values(changed.features[0]!.properties!)).toContain(12);
});

it("matches OpenLayers circle strokes, text alignment, opacity and dashes", async () => {
	const declarations = await compile(`
		#places [geometry|type="Point"] { image-type:circle; circle-radius:4; circle-fill-color:rgba(1,2,3,0); circle-fill-minOpacity:0.5; text-text:attr(id); text-textAlign:left; text-textBaseline:top; text-fill-color:rgba(0,0,0,0.5); text-stroke-color:white; text-stroke-opacity:0.25; }
		#places [geometry|type="LineString"] { stroke-color:green; stroke-lineDash:4; stroke-lineCap:butt; }
	`);
	const item = createSceneBuilder({vectorStyle: {declarations}})([layer])
		.groups[0]!;
	const point = valid(item).features[0]!.properties!;
	const value = (suffix: string) =>
		Object.entries(point).find(([key]) =>
			key.endsWith(suffix),
		)?.[1] as unknown;
	expect(value("circle-color")).toBe("rgb(1,2,3)");
	expect(value("circle-opacity")).toBe(0.5);
	expect(value("circle-stroke-width")).toBe(0);
	expect(value("text-color")).toBe("rgba(0,0,0,0.5)");
	expect(value("text-halo-color")).toBe("rgba(255,255,255,0.25)");
	const text = item.layers.find((l) => l.type === "symbol")!;
	expect(text.layout).toMatchObject({
		"text-anchor": "top-left",
		"text-justify": "auto",
	});
	const line = item.layers.find((l) => l.type === "line")!;
	expect(line.paint).toMatchObject({"line-dasharray": [4, 4]});
	expect(line.layout).toMatchObject({
		"line-cap": "butt",
		"line-join": "round",
	});
});

it("reports each style property that it does not draw once", async () => {
	const declarations = await compile(`
		#places {
			stroke-width: 2; stroke-offset: 3; stroke-lineDashOffset: 4; stroke-miterLimit: 0;
			fill-color: red; fill-colorAlpha: 0.5;
			image-type: circle; circle-radius: 5; circle-scale: 2; circle-stroke-lineDash: 4, 4;
			icon-displacement: 3, 3;
			text-text: "Label"; text-font: 12px sans-serif; text-rotation: 1; text-scale: 1;
			text-overflow: false; text-stroke: none;
			cursor: pointer; zIndex: 3;
		}
	`);
	const onUnsupported = vi.fn();
	const scene = createSceneBuilder({
		vectorStyle: {declarations, onUnsupported},
	});
	scene([layer], 5);
	scene([layer], 6);
	expect(onUnsupported.mock.calls.flat().sort()).toEqual([
		"circle.scale",
		"circle.stroke.lineDash",
		"fill.colorAlpha",
		"stroke.lineDashOffset",
		"stroke.offset",
		"text.rotation",
	]);
});

it("logs ignored style properties in development if there is no callback", async () => {
	const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
	const declarations = await compile(
		"#places { stroke-offset: 3; image-type: regularShape; }",
	);
	createSceneBuilder({vectorStyle: {declarations}})([layer], 5);
	expect(warn).not.toHaveBeenCalled();

	vi.stubEnv("NODE_ENV", "development");
	createSceneBuilder({vectorStyle: {declarations}})([layer], 5);
	expect(warn.mock.calls.flat()).toEqual([
		'[mapsight] The MapLibre renderer does not support "image-type: regularShape" in vector styles.',
		'[mapsight] The MapLibre renderer does not support "stroke-offset" in vector styles.',
	]);
});
