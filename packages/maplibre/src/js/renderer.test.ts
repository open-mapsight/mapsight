import {
	type StyleSpecification,
	validateStyleMin,
} from "@maplibre/maplibre-gl-style-spec";
import {
	createFeatureEditor,
	createHeadlessMapsightStore,
	features,
	lonLatToWebMercator,
	map,
	plain,
} from "@mapsight/ui-headless";
import {
	interactiveFeatures,
	osm,
	wms,
} from "@mapsight/ui-headless/config/map/layers";
import {describe, expect, it, vi} from "vitest";

import {selectExclusively} from "@mapsight/core/lib/feature-selections/actions";
import {
	animate,
	fitMapViewToLayerFeature,
	setLayerVisibility,
	updateMapSize,
} from "@mapsight/core/lib/map/actions";
import type {MapState} from "@mapsight/core/lib/map/state";
import {viewStateSelector} from "@mapsight/core/lib/map/state-selectors";
import type {Feature} from "@mapsight/core/types";

import {
	type MapLibreOptions,
	type MapLibreTarget,
	bindMapLibre,
	createSceneBuilder,
	fitCamera,
	fromCamera,
	toCamera,
	toConstraints,
} from "./index";

const park: Feature = {
	type: "Feature",
	id: "green:1",
	geometry: {type: "Point", coordinates: [1, 2]},
	properties: {name: "Garden"},
};

function setup() {
	const day = osm("https://{a-c}.example.invalid/{z}/{x}/{-y}", true, {
		isBaseLayer: true,
		attribution: "A & B",
	});
	const {store} = createHeadlessMapsightStore({
		...features({places: plain({features: [park]})}),
		...map(
			{
				places: interactiveFeatures("places", true, {}, "features", {
					clusterFeatures: true,
					clusterFeaturesOptions: {distance: 35, maxZoom: 14},
				}),
				night: {
					type: "MapboxVectorLayer",
					options: {
						styleUrl: "https://example.invalid/night.json",
						visible: false,
					},
					metaData: {isBaseLayer: true},
				},
				day: {...day, options: {...day.options, zIndex: -1}},
				weather: wms(
					"https://example.invalid/wms?lang=en",
					{layers: "rain/cloud", version: "1.1.1"},
					"EPSG:3857",
					true,
					{},
					0.3,
				),
			},
			{center: [0, 0], zoom: 8, maxZoom: 19},
		),
	});
	const render = vi.fn<MapLibreTarget["render"]>(),
		move = vi.fn<MapLibreTarget["move"]>(),
		resize = vi.fn();
	const binding = bindMapLibre(store, {
		render,
		move,
		constrain: vi.fn(),
		resize,
	});
	const scene = () => render.mock.lastCall![0];
	return {store, scene, move, binding, resize, render};
}
describe("Mercator camera", () => {
	it("round trips exact scale even when Redux exposes rounded zoom", () => {
		const view = fromCamera({center: [-74, 40], zoom: 8.25, bearing: 45});
		expect(view.zoom).toBe(9);
		expect(view.rotation).toBeCloseTo(-Math.PI / 4);
		expect(toCamera(view).zoom).toBeCloseTo(8.25);
		expect(toCamera(view).center?.[1]).toBeCloseTo(40);
		expect(toCamera({...view, zoom: 10}, view)).toEqual({zoom: 9});
		expect(toCamera({...view, rotation: 0}, view).bearing).toBeCloseTo(0);
		expect(
			toConstraints({
				minZoom: 3,
				maxZoom: 16,
				extent: [0, 0, ...lonLatToWebMercator(90, 45)],
			}),
		).toMatchObject({
			minZoom: 2,
			maxZoom: 15,
			maxBounds: [0, 0, expect.closeTo(90), expect.closeTo(45)],
		});
	});
	it("applies Mapsight fit defaults in GL zoom units and respects explicit zero values", () => {
		const bounds = [0, 0, 0, 0];
		expect(fitCamera(bounds, {}, {}, [400, 200])).toMatchObject({
			zoom: 16,
			duration: 300,
		});
		expect(
			fitCamera(bounds, {maxZoom: 1, duration: 0}, {}, [400, 200]),
		).toMatchObject({zoom: 0, duration: 0});
	});
	it("fits rotated bounds with inset, skip, clamp and keep-zoom options", () => {
		const wide = [-5000, 0, 5000, 0];
		const fit = fitCamera(wide, {}, {}, [400, 200]);
		const rotated = fitCamera(
			wide,
			{},
			{rotation: Math.PI / 2},
			[400, 200],
		);
		expect(rotated?.zoom).toBeCloseTo((fit?.zoom ?? 0) - 1);
		expect(
			fitCamera(wide, {keepZoom: true}, {zoom: 6}, [400, 200])?.zoom,
		).toBeCloseTo(5);
		expect(
			fitCamera(
				wide,
				{skipIfInView: true},
				{center: [0, 0], zoom: 5},
				[400, 200],
			),
		).toBeUndefined();
		const point = fitCamera(
			[0, 0, 0, 0],
			{padding: [0, 0, 0, 60], maxZoom: 12},
			{maxZoom: 10},
			[400, 200],
		);
		expect(point?.zoom).toBe(9);
		expect(point?.center?.[0]).toBeLessThan(0);
		expect(fitCamera([NaN, 0, 1, 2], {}, {}, [1, 2])).toBeUndefined();
	});
	it("ignores non-positive resolutions in limits and fits", () => {
		expect(
			toConstraints({
				minZoom: 3,
				maxZoom: 16,
				maxResolution: -1,
				minResolution: 0,
			}),
		).toMatchObject({minZoom: 2, maxZoom: 15});
		expect(
			fitCamera(
				[0, 0, 0, 0],
				{minResolution: -1, maxZoom: Number.NaN},
				{resolution: -1},
				[400, 200],
			),
		).toMatchObject({zoom: 16});
	});
});
describe("MapLibre binding", () => {
	it("styles draft handles independently and removes the preview on cancel", () => {
		const {store} = createHeadlessMapsightStore({
			...features({places: plain({features: [park]})}),
			...map(
				{sites: interactiveFeatures("places", true)},
				{center: [0, 0], zoom: 8},
			),
		});
		const editor = createFeatureEditor(store, {
			layerId: "sites",
			mode: "DRAW_LINESTRING",
		});
		const render = vi.fn<MapLibreTarget["render"]>();
		const styleEditorLayers = vi.fn<
			NonNullable<MapLibreOptions["styleEditorLayers"]>
		>((_snapshot, _id, defaults) =>
			defaults.map((layer) =>
				layer.type === "circle"
					? {...layer, paint: {...layer.paint, "circle-radius": 12}}
					: layer,
			),
		);
		const binding = bindMapLibre(
			store,
			{render, move: vi.fn(), resize: vi.fn(), constrain: vi.fn()},
			{editor, styleEditorLayers},
		);
		const groups = () => render.mock.lastCall![0].groups;
		const saved = groups()[0];
		expect(styleEditorLayers).not.toHaveBeenCalled();
		binding.edit([1, 2]);
		binding.edit([3, 4]);
		const draft = groups()[1]!;
		expect(styleEditorLayers).toHaveBeenLastCalledWith(
			editor.getSnapshot(),
			draft.id,
			expect.arrayContaining([expect.objectContaining({type: "circle"})]),
		);
		expect(
			draft.layers.find((layer) => layer.type === "circle"),
		).toMatchObject({
			source: draft.id,
			paint: {"circle-radius": 12},
		});
		expect(groups()[0]).toBe(saved);
		editor.cancel();
		expect(groups()).toEqual([saved]);
		binding.edit([1, 2]);
		binding.edit([3, 4]);
		expect(binding.edit([3, 4], groups()[1], {handle: 1})).toBe(true);
		expect(groups()).toHaveLength(1);
		expect(editor.getSnapshot().handles).toHaveLength(0);
		binding.dispose();
		editor.dispose();
	});

	it("builds valid GL styles with XYZ, WMS, clustered GeoJSON, order and attribution", () => {
		const {scene, binding} = setup();
		const {groups} = scene();
		expect(groups.map((group) => group.layerId)).toEqual([
			"day",
			"places",
			"weather",
		]);
		expect(groups[0]?.source).toMatchObject({
			type: "raster",
			scheme: "tms",
			attribution: "A &amp; B",
			tiles: ["a", "b", "c"].map(
				(sub) => "https://" + sub + ".example.invalid/{z}/{x}/{y}",
			),
		});
		expect(groups[1]?.source).toMatchObject({
			cluster: true,
			clusterRadius: 35,
			clusterMaxZoom: 13,
		});
		expect(groups[2]?.layers[0]?.paint).toEqual({"raster-opacity": 0.3});
		const raster = groups[2]?.source;
		const url = raster?.type === "raster" ? raster.tiles?.[0] : "";
		expect(url).toContain("?lang=en&");
		expect(url).toContain("SRS=EPSG%3A3857");
		expect(url).toContain("LAYERS=rain%2Fcloud");
		expect(url).toContain("BBOX={bbox-epsg-3857}");
		const style: StyleSpecification = {
			version: 8,
			sources: Object.fromEntries(
				groups.map((group) => [group.id, group.source]),
			),
			layers: groups.flatMap((group) => group.layers),
		};
		expect(validateStyleMin(style).map((err) => err.message)).toEqual([]);
		binding.dispose();
	});
	it("changes selection paint without copying data, moves once and switches base styles", () => {
		const {scene, store, binding, move, render} = setup();
		const before = scene().groups[1]!;
		binding.reportSize([400, 400]);
		binding.reportCamera({center: [0, 0], zoom: 8, bearing: 0});
		expect(render).toHaveBeenCalledTimes(1);
		expect(binding.press("places", park.id)).toBe(true);
		const after = scene().groups[1]!;
		expect(after.layers).not.toEqual(before.layers);
		if (after.source.type !== "geojson" || before.source.type !== "geojson")
			throw Error("missing GeoJSON");
		expect(after.source.data).toBe(before.source.data);
		expect(park.properties).toEqual({name: "Garden"});
		expect(move.mock.lastCall?.[0].center?.[0]).toBeCloseTo(1);
		expect(binding.hover("places", park.id)).toBe(true);
		binding.hover();
		expect(move).toHaveBeenCalledTimes(2);
		store.dispatch(setLayerVisibility("map", "night", true));
		expect(scene().styleUrl).toContain("night.json");
		expect(scene().groups.map((g) => g.layerId)).toEqual([
			"places",
			"weather",
		]);
		binding.dispose();
	});
	it("colors mouse and touch selections that have different names", () => {
		const layer = interactiveFeatures("places", true);
		layer.options!.selections = {
			mousedown: "select",
			touch: "preselect",
			mouseover: "highlight",
		};
		const {store} = createHeadlessMapsightStore({
			...features({places: plain({features: [park]})}),
			...map({places: layer}, {zoom: 5}),
		});
		const render = vi.fn<MapLibreTarget["render"]>();
		const binding = bindMapLibre(store, {
			render,
			constrain: vi.fn(),
			resize: vi.fn(),
			move: vi.fn(),
		});
		const colorOf = (touch: boolean) => {
			binding.release();
			binding.press("places", park.id, touch);
			const circle = render.mock.lastCall![0].groups[0]!.layers.find(
				({type}) => type === "circle",
			);
			const [, isActive, active, isHighlighted, highlight, normal] = (
				circle!.paint as {"circle-color": unknown[]}
			)["circle-color"] as [
				"case",
				[string, unknown, [string, string[]]],
				string,
				[string, unknown, [string, string[]]],
				string,
				string,
			];
			if (isActive[2][1].includes(park.id)) return active;
			return isHighlighted[2][1].includes(park.id) ? highlight : normal;
		};

		expect(colorOf(false)).toBe("#db3e28");
		expect(colorOf(true)).toBe("#e59213");
		binding.dispose();
	});

	it("releases the map's own selection on an empty press but keeps list selections", () => {
		const {store, binding} = setup();
		const selected = () =>
			(
				store.getState() as {
					featureSelections?: {select?: {features?: string[]}};
				}
			).featureSelections?.select?.features;
		expect(binding.press("places", park.id, false)).toBe(true);
		expect(selected()).toEqual([park.id]);
		binding.release();
		expect(selected()).toEqual([]);
		store.dispatch(
			selectExclusively("featureSelections", "select", park.id),
		);
		binding.release();
		expect(selected()).toEqual([park.id]);
		binding.dispose();
	});
	it("defers fits until layout and drops stale cluster results and late events", async () => {
		const {store, binding, move, resize} = setup();
		store.dispatch(
			fitMapViewToLayerFeature("map", "places", park.id, {maxZoom: 12}),
		);
		expect(move).toHaveBeenCalledTimes(1);
		binding.reportSize([300, 200]);
		expect(move.mock.lastCall?.[0].zoom).toBe(11);
		store.dispatch(updateMapSize("map"));
		expect(resize).toHaveBeenCalledOnce();
		await binding.expand("places", [1, 2], Promise.resolve(13));
		expect(move.mock.lastCall?.[0].zoom).toBe(13);
		const late = binding.expand("places", [1, 2], Promise.resolve(15));
		store.dispatch(setLayerVisibility("map", "places", false));
		await late;
		binding.dispose();
		store.dispatch(animate("map", {zoom: 3}));
		expect(move).toHaveBeenCalledTimes(3);
	});
	it("waits for room on both axes before fitting padded bounds once", () => {
		const {store, binding, move} = setup();
		move.mockClear();
		binding.reportSize([0, 0]);
		store.dispatch(
			animate("map", {
				bounds: [0, 0, 0, 0],
				padding: [20, 10, 40, 30],
				maxZoom: 12,
				duration: 0,
			}),
		);
		binding.reportSize([40, 200]);
		binding.reportSize([400, 50]);
		expect(move).not.toHaveBeenCalled();
		binding.reportSize([400, 200]);
		binding.reportSize([500, 300]);
		expect(move).toHaveBeenCalledOnce();
		expect(move.mock.lastCall?.[0]).toMatchObject({zoom: 11, duration: 0});
		binding.dispose();
	});

	it("preserves a one-time source fit across small initial layouts", () => {
		const {store} = createHeadlessMapsightStore({
			...features({places: plain({features: [park]})}),
			...map(
				{
					sites: interactiveFeatures("places", true, {}, "features", {
						fitAllFeaturesInView: "once",
						fitFeaturesInViewOptions: {
							skipIfInView: false,
							maxZoom: 14,
						},
					}),
				},
				{center: [0, 0], zoom: 8},
			),
		});
		const move = vi.fn<MapLibreTarget["move"]>();
		const binding = bindMapLibre(store, {
			render: vi.fn(),
			move,
			constrain: vi.fn(),
			resize: vi.fn(),
		});
		move.mockClear();
		binding.reportSize([32, 32]);
		binding.reportSize([640, 480]);
		binding.reportSize([320, 480]);
		expect(move).toHaveBeenCalledOnce();
		expect(move.mock.lastCall?.[0].zoom).toBe(13);
		binding.dispose();
	});

	it("lets a camera command supersede a fit waiting for padding", () => {
		const {store, binding, move} = setup();
		binding.reportSize([300, 40]);
		move.mockClear();
		store.dispatch(
			animate("map", {bounds: [0, 0, 0, 0], padding: [20, 0, 20, 0]}),
		);
		store.dispatch(animate("map", {zoom: 5}));
		binding.reportSize([300, 200]);
		expect(move).toHaveBeenCalledOnce();
		expect(move.mock.lastCall?.[0].zoom).toBe(4);
		binding.dispose();
	});

	it("drops a selection cleared between undersized layouts", () => {
		const {store, binding, move} = setup();
		move.mockClear();
		binding.press("places", park.id);
		binding.reportSize([300, 40]);
		store.dispatch(selectExclusively("featureSelections", "select", []));
		binding.reportSize([300, 200]);
		expect(move).not.toHaveBeenCalled();
		binding.dispose();
	});

	it("allows host styles and reports unsupported projections", () => {
		const unsupported = vi.fn();
		const scene = createSceneBuilder({
			onUnsupportedLayer: unsupported,
			styleLayers: (_layer, id) => [
				{
					type: "fill-extrusion",
					source: id,
					id: id + ":buildings",
					paint: {"fill-extrusion-height": ["get", "height"]},
				},
			],
		});
		const result = scene([
			{
				id: "buildings",
				definition: interactiveFeatures("buildings", true),
				features: [park],
			},
			{
				id: "other",
				definition: wms(
					"https://example.invalid/",
					{},
					"EPSG:4326",
					true,
				),
			},
		]);
		expect(unsupported).toHaveBeenCalledOnce();
		expect(result.groups[0]?.layers[0]?.type).toBe("fill-extrusion");
	});
	it("names a skipped layer and ignored settings once in development", () => {
		const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
		vi.stubEnv("NODE_ENV", "development");
		try {
			const scene = createSceneBuilder();
			const definition = wms(
				"https://example.invalid/",
				{},
				"EPSG:25832",
				true,
			);
			// Each change in the store creates a new layer object.
			scene([{id: "aerial", definition}]);
			scene([{id: "aerial", definition}]);
			scene([
				{
					id: "streets",
					definition: {
						type: "MapboxVectorLayer",
						options: {
							styleUrl: "https://example.invalid/style.json",
							opacity: 0.5,
						},
					},
				},
			]);
			expect(warn.mock.calls.flat()).toEqual([
				'[mapsight] The MapLibre renderer does not support the layer "aerial" (TileLayer, TileWMSSource) and skips it.',
				'[mapsight] The MapLibre renderer uses the style of the layer "streets" as it is and ignores its opacity and styleTransforms.',
			]);
		} finally {
			vi.unstubAllEnvs();
			warn.mockRestore();
		}
	});
	it("centers without changing scale and keeps the selected point in a smaller viewport", () => {
		const {store} = createHeadlessMapsightStore({
			...features({places: plain({features: [park]})}),
			...map(
				{
					sites: interactiveFeatures("places", true, {}, "features", {
						fitFeaturesInViewSelections: [],
						centerFeaturesInViewSelections: ["select"],
						centerFeaturesInViewOptions: {duration: 80},
						keepFeaturesInViewOptions: {skipIfInView: false},
					}),
				},
				{center: [0, 0], zoom: 19, maxZoom: 21},
			),
		});
		const move = vi.fn<MapLibreTarget["move"]>();
		const binding = bindMapLibre(store, {
			render: vi.fn(),
			move,
			constrain: vi.fn(),
			resize: vi.fn(),
		});
		binding.reportSize([640, 480]);
		binding.press("sites", park.id);
		expect(move.mock.lastCall?.[0]).toEqual({
			center: [expect.closeTo(1), expect.closeTo(2)],
			duration: 80,
		});
		binding.reportCamera({center: [1, 2], zoom: 18, bearing: 0});
		binding.reportSize([640, 480]);
		expect(move).toHaveBeenCalledTimes(2);
		binding.reportSize([320, 480]);
		expect(move.mock.lastCall?.[0].zoom).toBeCloseTo(18);
		binding.dispose();
	});

	it("does not treat the first layout after a collapsed one as a resize", () => {
		const {store} = createHeadlessMapsightStore({
			...features({places: plain({features: [park]})}),
			...map(
				{
					sites: interactiveFeatures("places", true, {}, "features", {
						keepAllFeaturesInView: true,
						keepFeaturesInViewOptions: {skipIfInView: false},
					}),
				},
				{center: [0, 0], zoom: 8},
			),
		});
		const move = vi.fn<MapLibreTarget["move"]>();
		const binding = bindMapLibre(store, {
			render: vi.fn(),
			move,
			constrain: vi.fn(),
			resize: vi.fn(),
		});
		// The binding first moves to the initial view.
		expect(move).toHaveBeenCalledOnce();
		binding.reportSize([0, 0]);
		binding.reportSize([640, 480]);
		expect(move).toHaveBeenCalledOnce();
		binding.reportSize([320, 480]);
		expect(move).toHaveBeenCalledTimes(2);
		binding.dispose();
	});

	it("drops an automatic fit if its layer disappears before layout", () => {
		const {binding, store, move} = setup();
		binding.press("places", park.id);
		store.dispatch(setLayerVisibility("map", "places", false));
		binding.reportSize([320, 480]);
		expect(move).toHaveBeenCalledOnce();
		binding.dispose();
	});

	it("does not navigate to a selection cleared before first layout", () => {
		const {binding, store, move} = setup();
		binding.press("places", park.id);
		store.dispatch(selectExclusively("featureSelections", "select", []));
		binding.reportSize([320, 480]);
		expect(move).toHaveBeenCalledOnce();
		binding.dispose();
	});

	it("moves when the selection comes from a list", () => {
		const {binding, store, move} = setup();
		binding.reportSize([400, 400]);
		store.dispatch(
			selectExclusively("featureSelections", "select", park.id),
		);
		expect(move.mock.lastCall?.[0].center?.[1]).toBeCloseTo(2);
		binding.dispose();
	});

	it("keeps animated zoom and fit targets in sync with Redux before moveend", () => {
		const {store} = createHeadlessMapsightStore({
			...features({places: plain({features: [park]})}),
			...map(
				{places: interactiveFeatures("places", true)},
				{center: [0, 0], zoom: 8, minZoom: 4, maxZoom: 11},
			),
		});
		const move = vi.fn<MapLibreTarget["move"]>();
		const binding = bindMapLibre(store, {
			render: vi.fn(),
			move,
			constrain: vi.fn(),
			resize: vi.fn(),
		});
		const currentZoom = () =>
			viewStateSelector(store.getState().map as MapState)?.zoom ?? 0;

		// Rapid zoom-in steps advance even before moveend reports back.
		store.dispatch(
			animate("map", {zoom: currentZoom() + 1, duration: 200}),
		);
		store.dispatch(
			animate("map", {zoom: currentZoom() + 1, duration: 200}),
		);
		expect(move.mock.calls.slice(-2).map((call) => call[0].zoom)).toEqual([
			8, 9,
		]);
		expect(currentZoom()).toBe(10);

		// Clamping prevents Redux view.zoom from overshooting maxZoom.
		store.dispatch(animate("map", {zoom: 15, duration: 200}));
		expect(currentZoom()).toBe(11);

		// A fit animation also updates Redux view so a mid-fit step uses the target zoom.
		binding.reportSize([400, 300]);
		store.dispatch(
			fitMapViewToLayerFeature("map", "places", park.id, {
				maxZoom: 7,
				duration: 400,
			}),
		);
		expect(currentZoom()).toBe(7);
		store.dispatch(
			animate("map", {zoom: currentZoom() - 1, duration: 200}),
		);
		expect(move.mock.lastCall?.[0].zoom).toBe(5);
		expect(currentZoom()).toBe(6);

		// A later camera report (e.g. interrupted animation) reconciles to actual camera.
		binding.reportCamera({center: [0, 0], zoom: 4.5, bearing: 0});
		expect(currentZoom()).toBe(6);
		expect(
			viewStateSelector(store.getState().map as MapState)?.resolution,
		).toBeCloseTo((2 * Math.PI * 6378137) / (512 * 2 ** 4.5));

		binding.dispose();
	});
});
