import {Provider} from "react-redux";

import {
	act,
	cleanup,
	fireEvent,
	renderHook,
	screen,
} from "@testing-library/react";
import {afterEach, describe, expect, it} from "vitest";

import {createFeatureSelectionSelector} from "@mapsight/core/lib/feature-selections/selectors";

import DesktopViewToggleButton from "../components/view-toggle-button/desktop-button";
import {FEATURE_SELECTIONS} from "../config/constants/controllers";
import {FEATURE_SELECTION_SELECT} from "../config/feature/selections";
import {create} from "../index";
import type {UiState} from "../types";
import useAppView from "./useAppView";

const selectSelection = createFeatureSelectionSelector(
	FEATURE_SELECTIONS,
	FEATURE_SELECTION_SELECT,
);

afterEach(cleanup);

function setup(uiState: UiState) {
	const {store} = create(
		null,
		() => undefined,
		{
			map: {layers: {}},
			featureSelections: {select: {features: ["place"]}},
		},
		{validateConfig: false, uiState},
	);
	const hook = renderHook(() => useAppView(), {
		wrapper: ({children}) => (
			<Provider store={store!}>
				<DesktopViewToggleButton />
				{children}
			</Provider>
		),
	});
	return {
		...hook,
		toggleWith: {
			"toggleView()": () => act(() => hook.result.current.toggleView()),
			"the built-in button": () =>
				fireEvent.click(screen.getByRole("button")),
		},
		getSelected: () => selectSelection(store!.getState())?.features,
	};
}

describe.each(["toggleView()", "the built-in button"] as const)("%s", (way) => {
	it.each([
		["desktop", "fullscreen"],
		["mobile", "mapOnly"],
	] as const)("switches between %s and %s", (view, overlayView) => {
		const {result, toggleWith} = setup({view});
		expect(result.current).toMatchObject({view, isOverlay: false});
		toggleWith[way]();
		expect(result.current).toMatchObject({
			view: overlayView,
			isOverlay: true,
		});
		toggleWith[way]();
		expect(result.current).toMatchObject({view, isOverlay: false});
	});

	it.each([
		["mobile", true, []],
		["mobile", false, ["place"]],
		["desktop", true, ["place"]],
	] as const)(
		"follows deselectFeaturesOnToggle on phones only (%s, %s)",
		(view, deselectFeaturesOnToggle, expected) => {
			const {toggleWith, getSelected} = setup({
				view,
				viewToggle: {deselectFeaturesOnToggle},
			});
			toggleWith[way]();
			expect(getSelected()).toEqual(expected);
		},
	);
});
