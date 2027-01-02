import "@mapsight/ol-bitmap/install-ol-node-env";

import Feature from "ol/Feature.js";
import LineString from "ol/geom/LineString.js";
import Point from "ol/geom/Point.js";
import Polygon from "ol/geom/Polygon.js";
import VectorLayer from "ol/layer/Vector.js";
import {fromLonLat} from "ol/proj.js";
import VectorSource from "ol/source/Vector.js";
import LRUCache from "ol/structs/LRUCache.js";
import CircleStyle from "ol/style/Circle.js";
import Fill from "ol/style/Fill.js";
import Icon from "ol/style/Icon.js";
import RegularShape from "ol/style/RegularShape.js";
import Stroke from "ol/style/Stroke.js";
import Style from "ol/style/Style.js";
import Text from "ol/style/Text.js";

import {renderPng} from "@mapsight/ol-bitmap";
import compileMapsightVectorStyle, {
	compileStyleDeclarations,
} from "@mapsight/vector-style-compiler";
import {createCanvas, loadImage} from "@napi-rs/canvas";
import {describe, expect, it} from "vitest";

import type {RootStyleDeclaration} from "@mapsight/lib-ol/index";
import declarationToStyle from "@mapsight/lib-ol/style/declarationToStyle";

import {canonicalizeFlatStyleCss} from "./codemod.ts";
import {
	normalizeDeclaration,
	toFlatStyle,
	withFlatStyleNormalization,
} from "./normalizer.ts";

const CONSTRUCTORS = {
	style: Style,
	fill: Fill,
	stroke: Stroke,
	text: Text,
	icon: Icon,
	circle: CircleStyle,
	regularShape: RegularShape,
};

type DeclarationFn = (
	env: Record<string, unknown>,
	props: Record<string, unknown>,
	geometryType: string,
	style?: string,
) => Record<string, Record<string, unknown>>;

/** Evaluate a compiled declaration module emitted by `compileStyleDeclarations`. */
async function loadDeclarationsFn(css: string): Promise<DeclarationFn> {
	const code = compileStyleDeclarations(css);
	const dataUrl = `data:text/javascript;base64,${Buffer.from(code, "utf8").toString("base64")}`;
	const mod = (await import(dataUrl)) as {default: DeclarationFn};
	return mod.default;
}

function makeMarkerDataUrl(): string {
	const canvas = createCanvas(20, 20);
	const ctx = canvas.getContext("2d");
	ctx.fillStyle = "#1d4ed8";
	ctx.beginPath();
	ctx.arc(10, 10, 8, 0, Math.PI * 2);
	ctx.fill();
	ctx.fillStyle = "#ffffff";
	ctx.fillRect(8, 6, 4, 8);
	return `data:image/png;base64,${canvas.toBuffer("image/png").toString("base64")}`;
}

async function countDiffPixels(pngA: Buffer, pngB: Buffer): Promise<number> {
	const [imgA, imgB] = await Promise.all([loadImage(pngA), loadImage(pngB)]);
	expect(imgA.width).toBe(imgB.width);
	expect(imgA.height).toBe(imgB.height);
	const canvasA = createCanvas(imgA.width, imgA.height);
	const canvasB = createCanvas(imgB.width, imgB.height);
	const ctxA = canvasA.getContext("2d");
	const ctxB = canvasB.getContext("2d");
	ctxA.drawImage(imgA, 0, 0);
	ctxB.drawImage(imgB, 0, 0);
	const dataA = ctxA.getImageData(0, 0, imgA.width, imgA.height).data;
	const dataB = ctxB.getImageData(0, 0, imgB.width, imgB.height).data;
	let diff = 0;
	for (let i = 0; i < dataA.length; i += 4) {
		if (
			dataA[i] !== dataB[i] ||
			dataA[i + 1] !== dataB[i + 1] ||
			dataA[i + 2] !== dataB[i + 2] ||
			dataA[i + 3] !== dataB[i + 3]
		) {
			diff++;
		}
	}
	return diff;
}

const CENTER: [number, number] = [10.0, 52.0];

function buildFeatures(): Feature[] {
	const [cx = 0, cy = 0] = fromLonLat(CENTER);
	const point = new Feature({
		geometry: new Point([cx - 120, cy + 40]),
		kind: "shape",
		state: "default",
	});
	const iconPoint = new Feature({
		geometry: new Point([cx + 120, cy + 40]),
		kind: "icon",
		state: "default",
	});
	const line = new Feature({
		geometry: new LineString([
			[cx - 180, cy - 80],
			[cx + 180, cy - 80],
		]),
		kind: "line",
		state: "select",
	});
	const polygon = new Feature({
		geometry: new Polygon([
			[
				[cx - 70, cy - 30],
				[cx + 70, cy - 30],
				[cx + 70, cy + 70],
				[cx - 70, cy + 70],
				[cx - 70, cy - 30],
			],
		]),
		kind: "poly",
		state: "default",
	});
	return [polygon, line, point, iconPoint];
}

async function renderWithDeclarationFn(
	declarationFn: DeclarationFn,
): Promise<Buffer> {
	const cache = new LRUCache<Style | null>(64);
	const layer = new VectorLayer({
		source: new VectorSource({features: buildFeatures()}),
		style: (feature) => {
			const props = feature.getProperties() as Record<string, unknown>;
			const geomType = feature.getGeometry()?.getType() ?? "Point";
			const groups = declarationFn({}, props, geomType, "demo");
			const styles: Style[] = [];
			for (const decl of Object.values(groups)) {
				const style = declarationToStyle(
					CONSTRUCTORS,
					decl as unknown as RootStyleDeclaration,
					"style",
					undefined,
					cache,
				);
				if (style) {
					styles.push(style);
				}
			}
			return styles;
		},
	});
	const bitmap = await renderPng({
		width: 240,
		height: 160,
		view: {center: CENTER, zoom: 15},
		background: "#f8fafc",
		layers: [{type: "layer", layer}],
	});
	return bitmap.buffer;
}

describe("pixel equivalence across Stage-1 compile, Stage-1 runtime, and Stage-2 flat style", () => {
	const markerUrl = makeMarkerDataUrl();

	const LEGACY_CSS = `
#demo [kind="poly"] {
	zIndex: 1;
	fill-color: #38bdf8;
	fill-opacity: 0.45;
	stroke-color: #0369a1;
	stroke-width: 2;
	stroke-lineJoin: round;
}
#demo [kind="line"] {
	zIndex: 2;
	stroke-color: #e11d48;
	stroke-width: 4;
	stroke-lineCap: round;
	stroke-lineDash: 8, 5;
	stroke-lineDashOffset: 2;
}
#demo [kind="shape"] {
	zIndex: 3;
	image-type: regularShape;
	regularShape-points: 5;
	regularShape-radius: 12;
	regularShape-radius2: 6;
	regularShape-fill-color: #f59e0b;
	regularShape-stroke-color: #78350f;
	regularShape-stroke-width: 2;
	regularShape-rotateWithView: true;
}
#demo [kind="icon"] {
	zIndex: 4;
	image-type: icon;
	icon-src: "${markerUrl}";
	icon-rotateWithView: false;
}
`;

	const FLAT_CSS = `
#demo [kind="poly"] {
	z-index: 1;
	fill-color: #38bdf8;
	fill-opacity: 0.45;
	stroke-color: #0369a1;
	stroke-width: 2;
	stroke-line-join: round;
}
#demo [kind="line"] {
	z-index: 2;
	stroke-color: #e11d48;
	stroke-width: 4;
	stroke-line-cap: round;
	stroke-line-dash: 8, 5;
	stroke-line-dash-offset: 2;
}
#demo [kind="shape"] {
	z-index: 3;
	image-type: regularShape;
	shape-points: 5;
	shape-radius: 12;
	shape-radius2: 6;
	shape-fill-color: #f59e0b;
	shape-stroke-color: #78350f;
	shape-stroke-width: 2;
	shape-rotate-with-view: true;
}
#demo [kind="icon"] {
	z-index: 4;
	image-type: icon;
	icon-src: "${markerUrl}";
	icon-rotate-with-view: false;
}
`;

	it("renders 0 differing pixels between legacy and Stage-1 compile pre-pass", async () => {
		const legacyProgram = compileMapsightVectorStyle(LEGACY_CSS);
		const prepassProgram = compileMapsightVectorStyle(
			canonicalizeFlatStyleCss(FLAT_CSS),
		);
		expect(prepassProgram).toBe(legacyProgram);

		const legacyFn = await loadDeclarationsFn(LEGACY_CSS);
		const prepassFn = await loadDeclarationsFn(
			canonicalizeFlatStyleCss(FLAT_CSS),
		);
		const [legacyPng, prepassPng] = await Promise.all([
			renderWithDeclarationFn(legacyFn),
			renderWithDeclarationFn(prepassFn),
		]);
		expect(await countDiffPixels(legacyPng, prepassPng)).toBe(0);
	});

	it("renders 0 differing pixels for Stage-1 runtime wrapper on runtime-safe flat styles", async () => {
		const legacyRuntimeSafe = `
#demo [kind="poly"] {
	zIndex: 1;
	fill-color: #38bdf8;
	fill-opacity: 0.45;
	stroke-color: #0369a1;
	stroke-width: 2;
	stroke-lineJoin: round;
}
#demo [kind="line"] {
	zIndex: 2;
	stroke-color: #e11d48;
	stroke-width: 4;
	stroke-lineCap: round;
	stroke-lineDash: 8, 5;
}
`;
		const flatRuntimeSafe = `
#demo [kind="poly"] {
	z-index: 1;
	fill-color: #38bdf8;
	fill-opacity: 0.45;
	stroke-color: #0369a1;
	stroke-width: 2;
	stroke-line-join: round;
}
#demo [kind="line"] {
	z-index: 2;
	stroke-color: #e11d48;
	stroke-width: 4;
	stroke-line-cap: round;
	stroke-line-dash: 8, 5;
}
`;
		const legacyFn = await loadDeclarationsFn(legacyRuntimeSafe);
		const rawFlatFn = await loadDeclarationsFn(flatRuntimeSafe);
		const wrapped = withFlatStyleNormalization({
			declarationFunction: rawFlatFn,
		});

		const [legacyPng, rawFlatPng, wrappedPng] = await Promise.all([
			renderWithDeclarationFn(legacyFn),
			renderWithDeclarationFn(rawFlatFn),
			renderWithDeclarationFn(wrapped.declarationFunction),
		]);

		// Negative control: un-normalized canonical names differ visibly (solid vs dashed line).
		expect(await countDiffPixels(legacyPng, rawFlatPng)).toBeGreaterThan(0);
		// Stage-1 runtime wrapper restores pixel-exact output.
		expect(await countDiffPixels(legacyPng, wrappedPng)).toBe(0);
	});

	it("renders 0 differing pixels between legacy declarationToStyle and Stage-2 OpenLayers flat style", async () => {
		const circleDecl: RootStyleDeclaration = {
			image: {type: {value: "circle"}},
			circle: {
				radius: {value: 14},
				fill: {color: {value: "#2563eb"}},
				stroke: {color: {value: "#0f172a"}, width: {value: 3}},
			},
			zIndex: {value: 2},
		};
		const {style: flatStyle} = toFlatStyle(
			normalizeDeclaration(circleDecl),
		);
		expect(flatStyle).toEqual({
			"circle-radius": 14,
			"circle-fill-color": "#2563eb",
			"circle-stroke-color": "#0f172a",
			"circle-stroke-width": 3,
			"z-index": 2,
		});

		const [cx = 0, cy = 0] = fromLonLat(CENTER);
		const legacyStyle = declarationToStyle(
			CONSTRUCTORS,
			circleDecl,
			"style",
			undefined,
			new LRUCache(4),
		)!;

		const [legacyBitmap, flatBitmap] = await Promise.all([
			renderPng({
				width: 120,
				height: 120,
				view: {center: CENTER, zoom: 15},
				background: "#ffffff",
				layers: [
					{
						type: "layer",
						layer: new VectorLayer({
							source: new VectorSource({
								features: [new Feature(new Point([cx, cy]))],
							}),
							style: legacyStyle,
						}),
					},
				],
			}),
			renderPng({
				width: 120,
				height: 120,
				view: {center: CENTER, zoom: 15},
				background: "#ffffff",
				layers: [
					{
						type: "layer",
						layer: new VectorLayer({
							source: new VectorSource({
								features: [new Feature(new Point([cx, cy]))],
							}),
							style: flatStyle!,
						}),
					},
				],
			}),
		]);

		expect(
			await countDiffPixels(legacyBitmap.buffer, flatBitmap.buffer),
		).toBe(0);
	});
});
