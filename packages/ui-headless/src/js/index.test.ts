import {readFileSync, readdirSync} from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";

import {describe, expect, it} from "vitest";

import {selectExclusively} from "@mapsight/core/lib/feature-selections/actions";
import {setData} from "@mapsight/core/lib/feature-sources/actions";
import {animate, setLayerVisibility} from "@mapsight/core/lib/map/actions";
import type {HeadlessMapController} from "@mapsight/core/lib/map/headless-controller";
import type {MapState} from "@mapsight/core/lib/map/state";
import {visibleLayersSelector} from "@mapsight/core/lib/map/state-selectors";
import type {State} from "@mapsight/core/types";

import {interactiveFeatures, metaData, osm} from "./config/map/layers";
import {
	FEATURE_SELECTIONS,
	FEATURE_SELECTION_SELECT,
	FEATURE_SOURCES,
	MAP,
	createCombinedVisibleLayersPlugin,
	createHeadlessMapsightStore,
	determineFeatureGroups,
	featureList,
	features,
	filterFeatures,
	getGeoJsonFeatureSortAnchor,
	haversineDistance,
	lonLatToWebMercator,
	map,
	mapExtentFromFeature,
	mapView,
	mapViewCenter,
	mapViewExtent,
	plain,
	sortFeaturesByDistance,
	translate,
	webMercatorToLonLat,
} from "./index";
import createFeatureSelectionDetailsUrlPlugin from "./plugins/common/feature-selection-details-url";
import uiReducers from "./store/reducers";
import {
	type RootStateSlice,
	createMainPanelContentTypeSelector,
	featureDetailsUrlSelector,
	searchResultSelectionFeaturesSelector,
	selectedFeatureSelector,
} from "./store/selectors";
import type {MapsightUiFeature} from "./types";

function makeFeature(
	id: string,
	lon: number,
	lat: number,
	extra: Record<string, unknown> = {},
): MapsightUiFeature {
	return {
		type: "Feature",
		id,
		geometry: {type: "Point", coordinates: [lon, lat]},
		properties: {
			id,
			name: `Feature ${id}`,
			...extra,
		},
	};
}

describe("@mapsight/ui-headless", () => {
	it("runs completely in Node without DOM or OpenLayers globals", () => {
		expect(typeof window).toBe("undefined");
		expect(typeof document).toBe("undefined");
		expect(translate("ui.feature-list.loading", "en")).toBeTruthy();
	});

	it("creates a headless store with dependent layer visibility, animate events, and plugins", () => {
		const config = {
			...map(
				{
					base: osm("https://example.invalid/{z}/{x}/{y}.png", true, {
						...metaData("Base", "Example", true, false, true),
					}),
					labels: osm(
						"https://example.invalid/labels/{z}/{x}/{y}.png",
						false,
						{
							...metaData("Labels", null, false, false, false),
							visibleWhenLayerIds: ["base"],
						},
					),
					pois: interactiveFeatures(
						"pois",
						true,
						metaData("POIs", "City", true),
					),
				},
				mapView(
					mapViewCenter(1171479, 6848253),
					mapViewExtent(666654, 5991588, 1671684, 7358588),
					14,
				),
			),
			...features({
				pois: plain({
					type: "FeatureCollection",
					features: [
						makeFeature("a", 10.52, 52.26, {
							detailsUrl: "https://example.invalid/details/a",
						}),
					],
				}),
				listCombined: {type: "combined", featureSourceNames: []},
			}),
			...featureList("listCombined", true),
		};

		const {store, controllers} = createHeadlessMapsightStore(config, {
			detailsUrlOrigins: ["https://example.invalid"],
			plugins: [
				[
					"combinedVisibleLayers",
					createCombinedVisibleLayersPlugin({
						combinedFeatureSourceId: "listCombined",
						members: ["pois"],
					}),
				],
				[
					"featureSelectionDetailsUrl",
					createFeatureSelectionDetailsUrlPlugin(),
				],
			],
		});

		const mapState = store.getState()[MAP] as MapState;
		expect(visibleLayersSelector(mapState)).toEqual([
			"base",
			"labels",
			"pois",
		]);

		// Hiding base hides dependent labels layer automatically.
		store.dispatch(setLayerVisibility(MAP, "base", false));
		expect(
			visibleLayersSelector(store.getState()[MAP] as MapState),
		).toEqual(["pois"]);

		// Animate emits to native/custom renderer listeners without OpenLayers.
		const mapController = controllers[MAP] as HeadlessMapController;
		const animations: unknown[] = [];
		mapController.on("animate", (opts) => animations.push(opts));
		store.dispatch(animate(MAP, {zoom: 16, duration: 250}));
		expect(animations).toEqual([{zoom: 16, duration: 250}]);

		// Selection populates selected feature & details URL via headless plugin.
		store.dispatch(
			selectExclusively(
				FEATURE_SELECTIONS,
				FEATURE_SELECTION_SELECT,
				"a",
			),
		);
		expect(selectedFeatureSelector(store.getState())?.id).toBe("a");
		expect(featureDetailsUrlSelector(store.getState())).toBe(
			"https://example.invalid/details/a",
		);

		// Replacing source data works seamlessly.
		store.dispatch(
			setData(FEATURE_SOURCES, "pois", {
				type: "FeatureCollection",
				features: [makeFeature("b", 10.53, 52.27)],
			}),
		);
		expect(
			(
				store.getState()[FEATURE_SOURCES] as Record<
					string,
					{data?: {features?: unknown[]}}
				>
			).pois?.data?.features,
		).toHaveLength(1);
	});

	it("projects WGS84 <-> Web Mercator accurately without proj4", () => {
		const [x, y] = lonLatToWebMercator(10.523575, 52.2653825);
		expect(x).toBeCloseTo(1171479, 0);
		expect(y).toBeCloseTo(6848253, 0);
		const [lon, lat] = webMercatorToLonLat(x, y);
		expect(lon).toBeCloseTo(10.523575, 6);
		expect(lat).toBeCloseTo(52.2653825, 6);

		const extent = mapExtentFromFeature(
			makeFeature("p", 10.523575, 52.2653825),
		);
		expect(extent?.[0]).toBeCloseTo(1171479, 0);
		expect(extent?.[1]).toBeCloseTo(6848253, 0);
	});

	it("computes spherical distances, non-point anchors, filtering, and numbered groups", () => {
		const dist = haversineDistance([10.52, 52.26], [10.53, 52.27]);
		expect(dist).toBeGreaterThan(1200);
		expect(dist).toBeLessThan(1400);

		const polyAnchor = getGeoJsonFeatureSortAnchor({
			geometry: {
				type: "Polygon",
				coordinates: [
					[
						[10.0, 52.0],
						[10.2, 52.0],
						[10.2, 52.4],
						[10.0, 52.4],
						[10.0, 52.0],
					],
				],
			},
		});
		expect(polyAnchor).toEqual([10.1, 52.2]);

		const near = makeFeature("near", 10.521, 52.261, {
			name: "Central Garage",
			group: "2) Garages",
		});
		const far = makeFeature("far", 10.6, 52.3, {
			name: "Outer Lot",
			group: "1) Priority",
		});
		const sorted = sortFeaturesByDistance(
			[far, near],
			{center: {title: "Center", x: 10.52, y: 52.26}},
			"center",
		);
		expect(sorted.map((f) => f.id)).toEqual(["near", "far"]);

		expect(filterFeatures("garage", [far, near]).map((f) => f.id)).toEqual([
			"near",
		]);

		const groups = determineFeatureGroups([near, far]);
		expect(groups.map((g) => g.name)).toEqual([
			"1) Priority",
			"2) Garages",
		]);
	});

	it("contains no OpenLayers or React DOM imports across source files", () => {
		const srcRoot = path.dirname(fileURLToPath(import.meta.url));
		const offenders: string[] = [];

		function walk(dir: string) {
			for (const entry of readdirSync(dir, {withFileTypes: true})) {
				const full = path.join(dir, entry.name);
				if (entry.isDirectory()) {
					walk(full);
				} else if (
					entry.name.endsWith(".ts") &&
					!entry.name.endsWith(".test.ts")
				) {
					const text = readFileSync(full, "utf8");
					if (
						/from\s+["'](ol(\/|["'])|@mapsight\/lib-ol|react-dom|react-aria|proj4)/.test(
							text,
						)
					) {
						offenders.push(path.relative(srcRoot, full));
					}
				}
			}
		}

		walk(srcRoot);
		expect(offenders).toEqual([]);
	});

	it("preserves public reducer, selector, and custom-reducer compatibility under strict TS", () => {
		const titled = uiReducers.app(undefined, {
			type: "SET_APP_TITLE",
			value: "Title",
		});
		expect(titled.title).toBe("Title");
		expect(
			uiReducers.app(titled, {type: "CUSTOM_ACTION", payload: 123}),
		).toBe(titled);

		const {store} = createHeadlessMapsightStore(
			{
				...map(
					{
						base: osm(
							"https://example.invalid/{z}/{x}/{y}.png",
							true,
						),
					},
					mapView(mapViewCenter(0, 0), mapViewExtent(0, 0, 1, 1), 10),
				),
				...features({}),
			},
			{
				reducers: {
					custom: (state, action) =>
						typeof action.type === "string" ? (state ?? 0) : 0,
				},
			},
		);
		expect((store.getState() as State).custom).toBe(0);

		const mainPanelSelector = createMainPanelContentTypeSelector({
			showSelectionInfo: true,
			showList: true,
			collapsible: false,
		});
		const coreState: State = {
			[FEATURE_SELECTIONS]: {[FEATURE_SELECTION_SELECT]: {features: []}},
			[FEATURE_SOURCES]: {},
		};
		expect(mainPanelSelector(coreState)).toEqual({
			feature: null,
			contentType: "list",
			collapsed: false,
		});

		const validFeature = makeFeature("ok", 10.5, 52.2);
		const emptySlice = {app: {}} as RootStateSlice;
		const partialSlice = {
			app: {
				searchResultSelectionFeatures: [
					{},
					{id: "x", geometry: {}, properties: {id: "x"}},
				],
			},
		} as RootStateSlice;
		const validSlice = {
			app: {searchResultSelectionFeatures: [validFeature]},
		} as RootStateSlice;

		expect(searchResultSelectionFeaturesSelector(emptySlice)).toEqual([]);
		expect(searchResultSelectionFeaturesSelector(partialSlice)).toEqual([]);
		expect(searchResultSelectionFeaturesSelector(emptySlice)).toBe(
			searchResultSelectionFeaturesSelector(partialSlice),
		);
		expect(searchResultSelectionFeaturesSelector(validSlice)).toEqual([
			validFeature,
		]);
		expect(searchResultSelectionFeaturesSelector(validSlice)).toBe(
			validSlice.app.searchResultSelectionFeatures,
		);
	});
});
