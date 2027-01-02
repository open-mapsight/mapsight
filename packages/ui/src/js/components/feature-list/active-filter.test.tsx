import {Provider} from "react-redux";

import {act, cleanup, fireEvent, render, screen} from "@testing-library/react";
import {afterEach, describe, expect, it, vi} from "vitest";

import {mergeFilterOptions} from "@mapsight/core/lib/filter/actions";

import {TAG_FILTER, TIME_FILTER} from "../../config/constants/controllers";
import {announceStatus} from "../../helpers/announce-status";
import {create} from "../../index";
import {
	filterListQuery,
	setTagGroupVisible,
	setTagVisible,
} from "../../store/actions";
import FeatureListActiveFilter from "./active-filter";
import FeatureList from "./index";

vi.mock("../../helpers/announce-status", () => ({announceStatus: vi.fn()}));

function createStore(list = {}) {
	return create(
		null,
		() => [],
		{
			featureSources: {
				places: {
					type: "noop",
					data: {type: "FeatureCollection", features: []},
				},
			},
			timeFilter: {},
			list: {featureSource: "places"},
		},
		{
			plugins: [],
			renderer: vi.fn(),
			tracking: false,
			uiState: {tagSwitcher: {featureSourceId: "places"}, list},
		},
	).store!;
}

const june = {fromDate: "2026-06-01T00:00:00.000Z", toDate: null};

afterEach(() => {
	cleanup();
	vi.useRealTimers();
});

describe("FeatureListActiveFilter", () => {
	it.each([
		["search text", filterListQuery("elm")],
		["tag", setTagVisible("places", "type", "slow", true)],
		["tag group", setTagGroupVisible("places", "type", true)],
		["date", mergeFilterOptions(TIME_FILTER, june)],
	])("shows and resets a %s", (_name, action) => {
		const store = createStore();
		render(
			<Provider store={store}>
				<FeatureListActiveFilter />
			</Provider>,
		);
		const group = screen.getByRole("group", {name: "Filter"});
		expect(group.textContent).toBe("");

		act(() => void store.dispatch(action as never));
		expect(group.textContent).toContain("Filter aktiv");

		fireEvent.click(
			screen.getByRole("button", {name: "Filter zurücksetzen"}),
		);
		expect(group.textContent).toBe("");
		expect(document.activeElement).toBe(group);
		expect(announceStatus).toHaveBeenLastCalledWith("Filter zurückgesetzt");

		const state = store.getState() as unknown as {
			app: {listQuery?: string};
			[TAG_FILTER]: {visibleTags?: object; visibleTagGroups?: object};
			[TIME_FILTER]: {options?: object};
		};
		expect(state.app.listQuery || "").toBe("");
		expect(state[TAG_FILTER].visibleTags ?? {}).toEqual({});
		expect(state[TAG_FILTER].visibleTagGroups ?? {}).toEqual({});
		const dates = Object.values(state[TIME_FILTER].options ?? {});
		expect(dates.filter(Boolean)).toEqual([]);
	});

	it("shows a tag of another source than the one of the switcher", () => {
		const store = createStore();
		store.dispatch(setTagVisible("places", "type", "slow", true));
		store.dispatch(setTagVisible("places", "type", "slow", false));
		store.dispatch(setTagVisible("events", "type", "music", true));
		render(
			<Provider store={store}>
				<FeatureListActiveFilter />
			</Provider>,
		);
		fireEvent.click(
			screen.getByRole("button", {name: "Filter zurücksetzen"}),
		);
		expect(screen.queryByText("Filter aktiv")).toBeNull();
	});

	it("also drops a search that is still being typed", () => {
		vi.useFakeTimers();
		const store = createStore({
			filterControl: true,
			showActiveFilter: true,
		});
		store.dispatch(setTagVisible("places", "type", "slow", true));
		render(
			<Provider store={store}>
				<FeatureList autoloadFeatureSource={false} />
			</Provider>,
		);
		fireEvent.click(
			screen.getByRole("button", {name: "In Liste suchen …"}),
		);
		const input = screen.getByRole("searchbox");
		fireEvent.change(input, {target: {value: "elm"}});
		fireEvent.click(
			screen.getByRole("button", {name: "Filter zurücksetzen"}),
		);
		expect(input).toHaveProperty("value", "");
		act(() => void vi.advanceTimersByTime(1000));
		expect(store.getState().app.listQuery).toBe("");
	});

	it("is only part of the list if the option is set", () => {
		const show = (list: object) => {
			const store = createStore(list);
			store.dispatch(filterListQuery("elm") as never);
			render(
				<Provider store={store}>
					<FeatureList autoloadFeatureSource={false} />
				</Provider>,
			);
			const isShown = screen.queryByText("Filter aktiv") !== null;
			cleanup();
			return isShown;
		};
		expect(show({})).toBe(false);
		expect(show({showActiveFilter: true})).toBe(true);
	});
});
