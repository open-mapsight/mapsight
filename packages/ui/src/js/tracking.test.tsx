import {act, fireEvent, render, screen} from "@testing-library/react";
import {beforeEach, expect, it, vi} from "vitest";

import {selectExclusively} from "@mapsight/core/lib/feature-selections/actions";
import type {ActionOrThunk} from "@mapsight/core/types";

import MapsightUi from "./components/instance";
import TimeFilter from "./components/time-filter";
import {FEATURE_SELECTIONS} from "./config/constants/controllers";
import {FEATURE_SELECTION_SELECT} from "./config/feature/selections";
import createSelectionPlugin from "./plugins/browser/piwik-track-feature-selection-event";
import createFullscreenPlugin from "./plugins/browser/piwik-track-fullscreen-toggle-event";
import {filterListQuery, setView} from "./store/actions";
import type {CreateOptions, MapsightUiStore} from "./types";

const page = window as Window & {_paq?: Array<unknown[]>};

beforeEach(() => {
	page._paq = [];
});

function runTrackedActions(tracking?: CreateOptions["tracking"]) {
	let store: MapsightUiStore | undefined;
	const createOptions: CreateOptions = {
		tracking,
		plugins: [
			["selection", createSelectionPlugin()],
			["fullscreen", createFullscreenPlugin()],
			[
				"store",
				{
					afterCreate: (context) => {
						store = context.store;
					},
				},
			],
		],
	};
	const {unmount} = render(
		<MapsightUi
			styleFunction={() => undefined}
			baseMapsightConfig={{
				[FEATURE_SELECTIONS]: {
					[FEATURE_SELECTION_SELECT]: {features: [], max: 1},
				},
			}}
			createOptions={createOptions}
		>
			<TimeFilter />
		</MapsightUi>,
	);
	const dispatch = (action: ActionOrThunk) =>
		act(() => void store!.dispatch(action));
	dispatch(filterListQuery("museum"));
	dispatch(setView("fullscreen"));
	dispatch(
		selectExclusively(
			FEATURE_SELECTIONS,
			FEATURE_SELECTION_SELECT,
			"museum-1",
		),
	);
	const reset = screen
		.getAllByRole("button")
		.find((button) => button.getAttribute("type") !== "submit")!;
	fireEvent.submit(reset.closest("form")!);
	fireEvent.click(reset);
	unmount();
	return page._paq!.map(([command, , action]) =>
		command === "trackSiteSearch" ? command : action,
	);
}

it("sends searches, selections, fullscreen and the time filter to Matomo", () => {
	expect(runTrackedActions()).toEqual([
		"trackSiteSearch",
		"FullscreenEnabled",
		"SelectedFeature",
		"Filtered",
		"FilterCleared",
	]);
});

it("sends nothing to Matomo with tracking: false", () => {
	expect(runTrackedActions(false)).toEqual([]);
});

it("passes searches to a custom handler instead", () => {
	const tracking = vi.fn();
	expect(runTrackedActions(tracking)).not.toContain("trackSiteSearch");
	expect(tracking).toHaveBeenCalledWith({
		type: "search",
		source: "list",
		query: "museum",
	});
});
