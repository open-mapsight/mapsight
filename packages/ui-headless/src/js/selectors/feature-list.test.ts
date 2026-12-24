import {expect, it} from "vitest";

import {featureList, features} from "../config";
import {plain} from "../config/feature/sources";
import {createHeadlessMapsightStore} from "../create-headless-app";
import {filterListQuery, nextListPage, setListPage} from "../store/actions";
import {createFeatureListSelector} from "./feature-list";

function createStore() {
	const {store} = createHeadlessMapsightStore(
		{
			...features({
				places: plain({
					type: "FeatureCollection",
					features: Array.from({length: 30}, (_, index) => ({
						type: "Feature",
						id: `place-${index}`,
						geometry: {type: "Point", coordinates: [10, 52]},
						properties: {
							name: index % 10 === 0 ? `Park ${index}` : "House",
						},
					})),
				}),
			}),
			...featureList("places", true),
		},
		{uiState: {list: {paginationControl: true, itemsPerPage: 10}}},
	);
	const select = createFeatureListSelector({sort: false});
	return {store, list: () => select(store.getState())};
}

it("stays on an existing page when the filter leaves fewer pages", () => {
	const {store, list} = createStore();
	store.dispatch(setListPage(2));
	expect(list()).toMatchObject({page: 2, featureCount: 30});

	store.dispatch(filterListQuery("park"));

	expect(list()).toMatchObject({page: 0, featureCount: 3});
	expect(list().filteredFeatures).toHaveLength(3);
});

it("does not go past the last page or before the first", () => {
	const {store, list} = createStore();
	for (let count = 0; count < 5; count++) {
		store.dispatch(nextListPage());
	}
	expect(list().page).toBe(2);
	expect(list().filteredFeatures).toHaveLength(10);

	store.dispatch(setListPage(-1));
	expect(list().page).toBe(0);
	expect(list().filteredFeatures).toHaveLength(10);
});
