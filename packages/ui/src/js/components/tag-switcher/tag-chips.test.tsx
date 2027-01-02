import {Provider} from "react-redux";

import {type Reducer, configureStore} from "@reduxjs/toolkit";
import {cleanup, fireEvent, render, screen} from "@testing-library/react";
import {afterEach, describe, expect, it} from "vitest";

import {FEATURE_SOURCES, TAG_FILTER} from "../../config/constants/controllers";
import uiReducers from "../../store/reducers";
import TagSwitcher from "./index";

afterEach(cleanup);

type VisibleTags = Record<string, Record<string, Record<string, boolean>>>;
type TagGroups = Record<string, {tags: string[]; andJunction?: boolean}>;

function renderSwitcher(
	places: TagGroups[],
	{
		visibleTags = {},
		tagSwitcher = {},
	}: {visibleTags?: VisibleTags; tagSwitcher?: Record<string, unknown>} = {},
) {
	const features = places.map((tagGroups, index) => ({
		id: String(index),
		properties: {tagGroups},
	}));
	const store = configureStore({
		reducer: {
			app: (
				state = {
					tagSwitcher: {
						show: true,
						featureSourceId: "places",
						featureSourcesControllerName: FEATURE_SOURCES,
						display: "chips",
						...tagSwitcher,
					},
				},
			) => state,
			[FEATURE_SOURCES]: (state = {places: {data: {features}}}) => state,
			[TAG_FILTER]: uiReducers[TAG_FILTER] as unknown as Reducer<{
				visibleTags: VisibleTags;
			}>,
		},
		preloadedState: {[TAG_FILTER]: {visibleTags}},
	});
	return render(
		<Provider store={store}>
			<TagSwitcher />
		</Provider>,
	);
}

const chip = (name: string) => screen.getByRole("button", {name});

const PLACES: TagGroups[] = [
	{Kind: {tags: ["Museum"]}, Extras: {tags: ["Step-free"]}},
	{Kind: {tags: ["Library"]}, Extras: {tags: ["Wi-Fi", "Step-free"]}},
	{Kind: {tags: ["Library"]}, Extras: {tags: ["Wi-Fi"]}},
];

describe("TagSwitcher with chips", () => {
	it("sorts the chips by count and updates the counts with the choice", () => {
		renderSwitcher(PLACES);
		expect(
			screen.getAllByRole("button").map((button) => button.textContent),
		).toEqual(["Library 2", "Museum 1", "Step-free 2", "Wi-Fi 2"]);

		fireEvent.click(chip("Museum 1"));

		expect(chip("Museum 1").getAttribute("aria-pressed")).toBe("true");
		expect(chip("Library 2").getAttribute("aria-pressed")).toBe("false");
		expect(chip("Step-free 1")).toBeTruthy();
	});

	it("does not choose a tag that leads to no feature", () => {
		renderSwitcher(PLACES);
		fireEvent.click(chip("Museum 1"));

		const wifi = chip("Wi-Fi 0");
		expect(wifi.getAttribute("aria-disabled")).toBe("true");
		fireEvent.click(wifi);
		expect(wifi.getAttribute("aria-pressed")).toBe("false");
	});

	it("keeps a chosen tag without features removable", () => {
		renderSwitcher(PLACES, {
			visibleTags: {
				places: {Kind: {Museum: true}, Extras: {"Wi-Fi": true}},
			},
		});
		fireEvent.click(chip("Wi-Fi 0"));
		expect(chip("Wi-Fi 0").getAttribute("aria-pressed")).toBe("false");
	});

	it("collapses a long group but shows its chosen tags", () => {
		const tags = Array.from({length: 12}, (_, index) => `Tag ${index + 1}`);
		renderSwitcher([{Kind: {tags}}], {
			visibleTags: {places: {Kind: {"Tag 12": true}}},
		});
		expect(screen.getAllByRole("button", {name: /^Tag/})).toHaveLength(9);
		expect(chip("Tag 12 1")).toBeTruthy();

		fireEvent.click(chip("Mehr (3)"));
		expect(screen.getAllByRole("button", {name: /^Tag/})).toHaveLength(12);
		expect(chip("Weniger").getAttribute("aria-expanded")).toBe("true");
	});

	it("shows groups and tags with the names of object properties", () => {
		const groupName: string = "constructor";
		const places: TagGroups[] = [
			{[groupName]: {tags: ["toString"]}, Kind: {tags: ["Museum"]}},
			{Kind: {tags: ["Library", "constructor"]}},
		];
		renderSwitcher(places, {
			visibleTags: {places: {Kind: {Museum: true}}},
		});
		expect(chip("toString 1")).toBeTruthy();
		expect(chip("constructor 1")).toBeTruthy();
		cleanup();

		renderSwitcher(places, {
			visibleTags: {places: {constructor: {toString: true}}},
		});
		expect(chip("constructor 0").getAttribute("aria-disabled")).toBe(
			"true",
		);
		cleanup();

		renderSwitcher(places, {tagSwitcher: {display: undefined}});
		expect(screen.getAllByRole("checkbox")).toHaveLength(4);
	});

	it("shows one checkbox per tag by default", () => {
		renderSwitcher(PLACES, {tagSwitcher: {display: undefined}});
		expect(screen.getAllByRole("checkbox")).toHaveLength(4);
	});
});
