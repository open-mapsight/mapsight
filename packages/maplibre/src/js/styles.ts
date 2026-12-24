import {Color} from "@maplibre/maplibre-gl-style-spec";
import type {RenderLayer} from "@mapsight/ui-headless/map-renderer";
import type {FeatureCollection} from "geojson";

import {getFilteredFeatures} from "@mapsight/core/lib/feature-selections/selectors";
import {isDevelopment} from "@mapsight/core/lib/helpers/isDevelopment";
import type {Feature} from "@mapsight/core/types";

import type {SourceLayer} from "./layers";

type Fields = Record<string, unknown>;
export type StyleDeclarations = (
	env: Fields,
	props: Fields,
	geometryType: string,
	style: string,
) => Fields;

export interface StyleView {
	zoom: number;
	resolution?: number;
	rotation?: number;
	size?: [number, number];
}

export function sameStyleView(a: StyleView, b: StyleView) {
	return (
		a.zoom === b.zoom &&
		a.resolution === b.resolution &&
		a.rotation === b.rotation &&
		a.size?.[0] === b.size?.[0] &&
		a.size?.[1] === b.size?.[1]
	);
}

export interface VectorStyleOptions {
	/** Output of compileStyleDeclarations, imported as a build artifact. */
	declarations: StyleDeclarations;
	env?: Fields;
	/** Resolve sprite rectangles or URLs to IDs registered by the host. */
	iconName?: (
		src: string,
		sprite: {x: number; y: number; width: number; height: number},
	) => string | {id: string; width: number; height: number} | undefined;
	/**
	 * Called once per map for each part of the style that is not drawn, for
	 * example `stroke.offset`. Without it, development builds log a warning.
	 */
	onUnsupported?: (property: string) => void;
}

type Values = Record<string, string | number>;
/** OpenLayers paints a style's fill, then stroke, image and text. Buckets with
 * the same zIndex keep that order, so outlines stay above their fills. */
const KIND_ORDER: Record<string, number> = {
	fill: 0,
	line: 1,
	circle: 2,
	icon: 3,
	text: 4,
};
const LINE_CAPS = new Set(["butt", "round", "square"]);
const LINE_JOINS = new Set(["bevel", "round", "miter"]);
/** OpenLayers never wraps labels; MapLibre wraps at 10 ems by default. */
const NO_WRAP_EMS = 1000;

const COLOR = ["color", "opacity", "minOpacity"];
/** The options that `symbols` translates, per part of a style. */
const TRANSLATED: Record<string, readonly string[]> = {
	fill: COLOR,
	stroke: [
		...COLOR,
		"width",
		"widthOffset",
		"lineDash",
		"lineCap",
		"lineJoin",
	],
	circle: [
		"radius",
		...COLOR.map((option) => "fill." + option),
		...COLOR.map((option) => "stroke." + option),
		"stroke.width",
	],
	icon: [
		"src",
		"offsetX",
		"offsetY",
		"sizeX",
		"sizeY",
		"anchorX",
		"anchorY",
		"opacity",
		"scale",
		"rotation",
	],
	text: [
		"text",
		"font",
		"placement",
		"offsetX",
		"offsetY",
		"textAlign",
		"textBaseline",
		...COLOR.map((option) => "fill." + option),
		...COLOR.map((option) => "stroke." + option),
		"stroke.width",
	],
};
/** Has no effect in current versions of OpenLayers either. */
const OBSOLETE_OPTION = "snapToPixel";

interface Symbolizer {
	key: string;
	type: "circle" | "line" | "fill" | "symbol";
	z: number;
	rank: number;
	paint: Values;
	layout: Values;
	staticLayout: Fields;
	staticPaint: Fields;
}

function record(value: unknown): Fields {
	return typeof value === "object" && value !== null ? (value as Fields) : {};
}
function read(group: Fields, path: string) {
	let value: unknown = group;
	for (const segment of path.split(".")) value = record(value)[segment];
	return record(value).value;
}

/** Values that switch an option off or repeat its default. */
function isNeutral(option: string, value: unknown) {
	const text = String(value);
	return (
		["", "0", "false", "none", "unset"].includes(text) ||
		(option.endsWith("scale") && text === "1")
	);
}

function reportUntranslated(
	part: string,
	declared: Fields,
	unsupported: (property: string) => void,
	path = "",
) {
	for (const [name, raw] of Object.entries(declared)) {
		if (name === "value") {
			if (
				path &&
				path !== OBSOLETE_OPTION &&
				!TRANSLATED[part]?.includes(path) &&
				!isNeutral(path, raw)
			)
				unsupported(part + "." + path);
		} else
			reportUntranslated(
				part,
				record(raw),
				unsupported,
				path ? path + "." + name : name,
			);
	}
}

function symbols(
	declarations: Fields,
	geometry: string,
	alpha: number,
	options: VectorStyleOptions,
	unsupported: (property: string) => void,
) {
	const result: Symbolizer[] = [];
	const reports = Boolean(options.onUnsupported) || isDevelopment();
	for (const [name, raw] of Object.entries(declarations)) {
		const group = record(raw);
		const str = (path: string, fallback = "") => {
			const value = read(group, path);
			return typeof value === "string" || typeof value === "number"
				? String(value)
				: fallback;
		};
		const num = (path: string, fallback: number) => {
			const value = Number.parseFloat(str(path));
			return Number.isFinite(value) ? value : fallback;
		};
		const opacity = (path: string) =>
			alpha * Math.min(1, Math.max(0, num(path + ".opacity", 1)));
		function paint(path: string, fallback: string) {
			const color = str(path + ".color", fallback);
			const minimum = Math.min(1, num(path + ".minOpacity", 0));
			const value = minimum > 0 && Color.parse(color);
			if (value && value.a * opacity(path) < minimum * alpha) {
				const [r, g, b] = value.rgb;
				return {
					color:
						"rgb(" +
						[r, g, b].map((n) => Math.round(n * 255)).join(",") +
						")",
					opacity: alpha * minimum,
				};
			}
			return {color, opacity: opacity(path)};
		}
		/** Fold the stylesheet opacity into the color, for text and halo, which
		 * share one MapLibre opacity. The layer alpha stays in text-opacity. */
		function folded(path: string, fallback: string) {
			const {color, opacity} = paint(path, fallback);
			const value = Color.parse(color);
			if (!value) return color;
			const [r, g, b, a] = value.rgb;
			const own = alpha > 0 ? opacity / alpha : 0;
			return (
				"rgba(" +
				[r, g, b].map((n) => Math.round(n * 255)).join(",") +
				"," +
				a * own +
				")"
			);
		}
		if (str("display") === "none") continue;
		if (group.geometry) {
			unsupported("geometry");
			continue;
		}
		const z = num("zIndex", 0);
		function report(part: string) {
			if (reports)
				reportUntranslated(part, record(group[part]), unsupported);
		}
		function emit(
			type: Symbolizer["type"],
			kind: string,
			paint: Values,
			layout: Values = {},
			staticLayout: Fields = {},
			staticPaint: Fields = {},
		) {
			const key = JSON.stringify([
				name,
				z,
				kind,
				staticLayout,
				staticPaint,
			]);
			result.push({
				key,
				type,
				z,
				rank: KIND_ORDER[kind] ?? 0,
				paint,
				layout,
				staticLayout,
				staticPaint,
			});
		}
		if (
			geometry.endsWith("Polygon") &&
			group.fill &&
			str("fill") !== "none" &&
			str("fill.color") !== "none"
		) {
			report("fill");
			const fill = paint("fill", "#000");
			emit("fill", "fill", {
				"fill-color": fill.color,
				"fill-opacity": fill.opacity,
			});
		}
		if (
			!geometry.endsWith("Point") &&
			group.stroke &&
			str("stroke") !== "none" &&
			str("stroke.color") !== "none"
		) {
			report("stroke");
			const stroke = paint("stroke", "#000");
			const width = Math.max(
				0,
				num("stroke.width", 1) + num("stroke.widthOffset", 0),
			);
			const dashText = str("stroke.lineDash").trim();
			const dash = dashText ? dashText.split(/[ ,]+/).map(Number) : [];
			const staticPaint: Fields = {};
			if (
				width > 0 &&
				dash.length &&
				dash.every((n) => Number.isFinite(n) && n >= 0) &&
				dash.some((n) => n > 0)
			)
				// Canvas repeats an odd dash list, e.g. 4 means 4 on, 4 off.
				staticPaint["line-dasharray"] = (
					dash.length % 2 ? [...dash, ...dash] : dash
				).map((n) => n / width);
			// OpenLayers defaults to round caps and joins; MapLibre to butt and miter.
			const cap = str("stroke.lineCap", "round");
			const join = str("stroke.lineJoin", "round");
			emit(
				"line",
				"line",
				{
					"line-color": stroke.color,
					"line-width": width,
					"line-opacity": stroke.opacity,
				},
				{},
				{
					"line-cap": LINE_CAPS.has(cap) ? cap : "round",
					"line-join": LINE_JOINS.has(join) ? join : "round",
				},
				staticPaint,
			);
		}
		const image = str("image.type", "none");
		if (geometry.endsWith("Point") && image === "circle") {
			report("circle");
			const fill = paint("circle.fill", "transparent");
			const stroke = paint("circle.stroke", "transparent");
			// Like OpenLayers, only a declared stroke is drawn, 1px by default.
			const stroked =
				Object.keys(record(record(group.circle).stroke)).length > 0 &&
				str("circle.stroke") !== "none" &&
				stroke.color !== "none";
			emit("circle", "circle", {
				"circle-radius": Math.max(0, num("circle.radius", 5)),
				"circle-color": fill.color,
				"circle-opacity": fill.opacity,
				"circle-stroke-color": stroked ? stroke.color : "transparent",
				"circle-stroke-opacity": stroke.opacity,
				"circle-stroke-width": stroked
					? Math.max(0, num("circle.stroke.width", 1))
					: 0,
			});
		} else if (geometry.endsWith("Point") && image === "icon") {
			report("icon");
			const src = str("icon.src");
			const sprite = {
				x: num("icon.offsetX", 0),
				y: num("icon.offsetY", 0),
				width: num("icon.sizeX", 0),
				height: num("icon.sizeY", 0),
			};
			const icon = options.iconName ? options.iconName(src, sprite) : src;
			if (icon) {
				const id = typeof icon === "string" ? icon : icon.id;
				const size = typeof icon === "string" ? sprite : icon;
				function offset(path: string, dimension: number) {
					if (!str(path)) return 0;
					if (!dimension) {
						unsupported(path);
						return 0;
					}
					const anchor = num(path, 0.5);
					return (
						dimension / 2 -
						(str(path).endsWith("px") ? anchor : anchor * dimension)
					);
				}
				emit(
					"symbol",
					"icon",
					{"icon-opacity": opacity("icon")},
					{
						"icon-image": id,
						"icon-size": Math.max(0, num("icon.scale", 1)),
						"icon-rotate":
							(num("icon.rotation", 0) * 180) / Math.PI,
					},
					{
						"icon-allow-overlap": true,
						"icon-offset": [
							offset("icon.anchorX", size.width),
							offset("icon.anchorY", size.height),
						],
					},
				);
			}
		} else if (image !== "none" && image !== "circle" && image !== "icon")
			unsupported("image-type=" + image);
		if (str("text.text")) {
			report("text");
			const size =
				Number.parseFloat(
					/([\d.]+)px/.exec(str("text.font"))?.[1] ?? "",
				) || 12;
			const line = str("text.placement") === "line";
			const staticLayout: Fields = {
				"symbol-placement": line ? "line" : "point",
				"text-offset": [
					num("text.offsetX", 0) / size,
					num("text.offsetY", 0) / size,
				],
			};
			if (!line) {
				// OpenLayers aligns the label at the point, centred by default.
				const align = str("text.textAlign");
				const baseline = str("text.textBaseline");
				const x =
					align === "left" || align === "start"
						? "left"
						: align === "right" || align === "end"
							? "right"
							: "";
				const y =
					baseline === "top" || baseline === "hanging"
						? "top"
						: baseline === "bottom" ||
							  baseline === "alphabetic" ||
							  baseline === "ideographic"
							? "bottom"
							: "";
				if (x || y) {
					staticLayout["text-anchor"] = x && y ? y + "-" + x : x || y;
					staticLayout["text-justify"] = "auto";
				}
				staticLayout["text-max-width"] = NO_WRAP_EMS;
			}
			emit(
				"symbol",
				"text",
				{
					"text-color": folded("text.fill", "#000"),
					"text-opacity": alpha,
					"text-halo-color": folded("text.stroke", "transparent"),
					"text-halo-width": Math.min(
						size / 4,
						Math.max(0, num("text.stroke.width", 0) / 2),
					),
				},
				{"text-field": str("text.text"), "text-size": size},
				staticLayout,
			);
		}
	}
	return result;
}

interface Bucket {
	prefix: string;
	style: Symbolizer;
}
interface Base {
	view: StyleView;
	features: readonly Feature[];
	byId: Map<string, Feature>;
	buckets: Map<string, Bucket>;
	data: FeatureCollection;
	resolve: (feature: Feature, state?: string) => Symbolizer[];
}

/** Encode common paint and layout values on a copy of the input. Only selected
 * features need re-evaluation on hover. The source stays in the GL worker. */
function makeBase(
	layer: RenderLayer,
	features: readonly Feature[],
	view: StyleView,
	options: VectorStyleOptions,
	property: string,
	alpha: number,
	warn: (property: string) => void,
): Base {
	const style = layer.definition.options?.style;
	const env: Fields = {
		imagesUrl: "",
		...options.env,
		...(typeof style === "string" ? {style} : record(style)),
		zoom: Math.round(view.zoom),
		resolution:
			view.resolution ?? (2 * Math.PI * 6378137) / (256 * 2 ** view.zoom),
		rotation: view.rotation ?? 0,
		size: view.size,
	};
	const styleName = typeof env.style === "string" ? env.style : "default";
	const buckets = new Map<string, Bucket>();
	const byId = new Map<string, Feature>();
	function resolve(feature: Feature, state?: string) {
		const props = {
			...feature.properties,
			id: feature.id,
			...(state ? {state} : {}),
		};
		return symbols(
			options.declarations(env, props, feature.geometry.type, styleName),
			feature.geometry.type,
			alpha,
			options,
			warn,
		);
	}
	const data: FeatureCollection = {type: "FeatureCollection", features: []};
	for (const feature of features) {
		if (!feature.geometry) continue;
		if (feature.geometry.type === "GeometryCollection") {
			warn("GeometryCollection");
			continue;
		}
		const id = String(feature.id);
		byId.set(id, feature);
		const properties: Fields = {...feature.properties, [property]: id};
		for (const style of resolve(feature)) {
			let bucket = buckets.get(style.key);
			if (!bucket) {
				bucket = {prefix: "__mapsight_s" + buckets.size + "_", style};
				buckets.set(style.key, bucket);
			}
			properties[bucket.prefix] = true;
			for (const [key, value] of Object.entries({
				...style.paint,
				...style.layout,
			}))
				properties[bucket.prefix + key] = value;
		}
		data.features.push({...feature, properties});
	}
	return {view, features, byId, buckets, data, resolve};
}

function materialize(
	base: Base,
	layer: RenderLayer,
	id: string,
	property: string,
): SourceLayer[] {
	const overrides = new Map<string, Map<string, Symbolizer>>();
	const active = new Set<string>();
	const buckets = new Map(base.buckets);
	for (const [state, selection] of Object.entries(layer.selections ?? {})) {
		for (const featureId of getFilteredFeatures(selection) ?? []) {
			const feature = base.byId.get(featureId);
			if (!feature || active.has(featureId)) continue;
			active.add(featureId);
			for (const style of base.resolve(feature, state)) {
				if (!buckets.has(style.key))
					buckets.set(style.key, {prefix: "", style});
				let values = overrides.get(style.key);
				if (!values) {
					values = new Map();
					overrides.set(style.key, values);
				}
				values.set(featureId, style);
			}
		}
	}
	return [...buckets.values()]
		.sort((a, b) => a.style.z - b.style.z || a.style.rank - b.style.rank)
		.map(({prefix, style}) => {
			const selected = overrides.get(style.key);
			const visible = prefix ? ["has", prefix] : false;
			const filter = active.size
				? [
						"case",
						["in", ["get", property], ["literal", [...active]]],
						[
							"in",
							["get", property],
							["literal", [...(selected?.keys() ?? [])]],
						],
						visible,
					]
				: visible;
			function fields(section: "paint" | "layout"): Fields {
				return Object.fromEntries(
					Object.entries(style[section]).map(
						([key, value]): [string, unknown] => {
							const normal = prefix
								? ["get", prefix + key]
								: value;
							if (!selected) return [key, normal];
							const cases = [...selected].flatMap(
								([featureId, s]) => [
									featureId,
									s[section][key],
								],
							);
							return [
								key,
								["match", ["get", property], ...cases, normal],
							];
						},
					),
				);
			}
			// All fields above are drawn from the fixed symbolizer property sets.
			return {
				id: id + ":style:" + style.key,
				source: id,
				type: style.type,
				filter,
				paint: {...style.staticPaint, ...fields("paint")},
				layout: {...style.staticLayout, ...fields("layout")},
			} as SourceLayer;
		});
}

function describe(key: string) {
	if (key === "GeometryCollection")
		return "[mapsight] The MapLibre renderer does not draw features with a GeometryCollection.";
	const property = key.replaceAll(".", "-").replace("=", ": ");
	return `[mapsight] The MapLibre renderer does not support "${property}" in vector styles.`;
}

export function createVectorStyler(
	options: VectorStyleOptions,
	property: string,
) {
	const cache = new WeakMap<RenderLayer["definition"], Base>();
	const reported = new Set<string>();
	function warn(key: string) {
		if (reported.has(key)) return;
		reported.add(key);
		if (options.onUnsupported) options.onUnsupported(key);
		else if (isDevelopment()) console.warn(describe(key));
	}
	return (
		layer: RenderLayer,
		features: readonly Feature[],
		id: string,
		view: StyleView,
		alpha: number,
	) => {
		let base = cache.get(layer.definition);
		if (!base || base.view !== view || base.features !== features) {
			base = makeBase(
				layer,
				features,
				view,
				options,
				property,
				alpha,
				warn,
			);
			cache.set(layer.definition, base);
		}
		return {
			data: base.data,
			layers: materialize(base, layer, id, property),
		};
	};
}
