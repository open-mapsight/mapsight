import {expect, it, vi} from "vitest";

import {selectExclusively} from "@mapsight/core/lib/feature-selections/actions";
import {setViewCenter} from "@mapsight/core/lib/map/actions";
import type {Feature} from "@mapsight/core/types";

import {interactiveFeatures} from "./config/map/layers";
import {
	type RenderLayer,
	createFeatureListSelector,
	createFeatureNavigation,
	createHeadlessMapsightStore,
	featureList,
	features,
	filterListQuery,
	highlightSelectionFeatureIdsSelector,
	map,
	plain,
	preselectSelectionFeatureIdsSelector,
	selectListFeature,
	selectSelectionFeatureIdsSelector,
	setListPage,
} from "./runtime";

vi.mock("react", () => {
	throw new Error("Runtime imported React");
});
vi.mock("react-redux", () => {
	throw new Error("Runtime imported React Redux");
});

const points: Feature[] = ["Big Park", "Garden", "Small Park"].map(
	(name, index) => ({
		type: "Feature",
		id: String(index),
		properties: {name},
		geometry: {type: "Point", coordinates: [index, index]},
	}),
);

function setup(showSelectedOnly = false) {
	return createHeadlessMapsightStore(
		{
			...features({places: plain({features: points})}),
			...map(
				{sites: interactiveFeatures("places", true)},
				{center: [0, 0], zoom: 5},
			),
			...featureList("places", true),
		},
		{
			uiState: {
				list: {
					paginationControl: true,
					itemsPerPage: 1,
					showSelectedOnly,
					selectionBehaviorSelection: "preselect",
				},
			},
		},
	).store;
}

it("reads a memoized list without React, filtering before paging even with sorting off", () => {
	const store = setup();
	const page = createFeatureListSelector({sort: false});
	const read = () => page(store.getState());
	store.dispatch(filterListQuery("park"));
	const first = read();
	expect(first.featureCount).toBe(2);
	expect(first.filteredFeatures[0]?.id).toBe("0");
	store.dispatch(setViewCenter("map", [100, 100]));
	expect(read()).toBe(first);
	store.dispatch(setListPage(1));
	expect(read().filteredFeatures.map((row) => row.id)).toEqual(["2"]);
});
it("selects before pagination, clears hover and respects the configured selection", () => {
	const store = setup(true);
	const page = createFeatureListSelector();
	// Like the web list, every row shows until something is selected.
	expect(page(store.getState()).featureCount).toBe(3);
	store.dispatch(setListPage(2));
	store.dispatch(selectExclusively("featureSelections", "highlight", "2"));
	store.dispatch(selectListFeature(1));
	const state = store.getState();
	expect(highlightSelectionFeatureIdsSelector(state)).toEqual([]);
	expect(selectSelectionFeatureIdsSelector(state)).toEqual([]);
	expect(preselectSelectionFeatureIdsSelector(state)).toEqual(["1"]);
	expect(page(state)).toMatchObject({featureCount: 1, page: 0});
	expect(page(state).filteredFeatures.map((row) => row.id)).toEqual(["1"]);
	store.dispatch(selectListFeature(null));
	expect(page(store.getState())).toMatchObject({featureCount: 3, page: 2});
});

it("centers once per data source and can keep all features visible after resize", () => {
	const navigation = createFeatureNavigation();
	const layer: RenderLayer = {
		id: "sites",
		features: points,
		definition: interactiveFeatures("places", true, {}, "features", {
			centerAllFeaturesInView: "once",
			centerFeaturesInViewOptions: {duration: 15},
			keepAllFeaturesInView: true,
			keepFeaturesInViewOptions: {padding: [1, 2, 3, 4]},
		}),
	};
	expect(navigation.changed({...layer, features: []})).toBeUndefined();
	expect(navigation.changed(layer)).toMatchObject({
		type: "animate",
		options: {
			duration: 15,
			center: [expect.closeTo(111319.49, 1), expect.any(Number)],
		},
	});
	expect(
		navigation.changed({...layer, features: [...points]}),
	).toBeUndefined();
	expect(navigation.resized(layer)).toMatchObject({
		type: "fit",
		options: {keepZoom: true, padding: [1, 2, 3, 4]},
	});
});

it("navigates to a kept selection only when its feature first appears", () => {
	const navigation = createFeatureNavigation();
	const loading = {
		id: "sites",
		definition: interactiveFeatures("places", true),
		features: [points[0]!],
		selections: {select: {features: ["1"]}},
	} as RenderLayer;
	const loaded: RenderLayer = {...loading, features: points};
	expect(navigation.changed(loaded, loading)).toMatchObject({type: "fit"});
	const refreshed: RenderLayer = {
		...loaded,
		features: points.map((feature) => ({...feature})),
	};
	expect(navigation.changed(refreshed, loaded)).toBeUndefined();
});

it("shares pagination defaults with the initial state for partial list options", () => {
	const rows = Array.from({length: 12}, (_, i) => ({
		...points[0]!,
		id: String(i),
	}));
	const {store} = createHeadlessMapsightStore({
		...features({places: plain({features: rows})}),
		...featureList("places", true),
	});
	const select = createFeatureListSelector();
	const state = store.getState();
	expect(select(state).filteredFeatures).toHaveLength(12);
	const paged = select({
		...state,
		app: {...state.app, list: {paginationControl: true}},
	});
	expect(paged.filteredFeatures).toHaveLength(10);
	expect(paged.featureCount).toBe(12);
});
