import {Provider} from "react-redux";

import {configureStore} from "@reduxjs/toolkit";
import {act, cleanup, render} from "@testing-library/react";
import {afterEach, describe, expect, it, vi} from "vitest";

import type {MainPanelPosition} from "../../types";
import MainPanelContainer from "./container";
import {MainPanelContextProvider, useMainPanelContext} from "./context";

const target = document.createElement("div");
const holdSize = vi.fn(
	(_size: number[], _anchor: string, _padding?: number[]) => () => {},
);
const controller = {getMap: () => ({getTargetElement: () => target}), holdSize};

vi.mock("../../hooks/useMapController", () => ({default: () => controller}));
vi.mock("../../store/selectors", () => {
	const open = {collapsed: false, contentType: "selectionInfo"};
	const closed = {collapsed: true, contentType: null};
	return {
		selectedFeatureSelector: (state: string | null) => state && {id: state},
		createMainPanelContentTypeSelector: () => (state: string | null) =>
			state ? open : closed,
	};
});

function setup(selected: string | null, panelPosition: MainPanelPosition) {
	const store = configureStore({
		reducer: (state: string | null = selected, action) =>
			action.type === "select"
				? (action as unknown as {payload: string | null}).payload
				: state,
	});
	const states: boolean[] = [];
	function Content() {
		states.push(useMainPanelContext().collapsed);
		return null;
	}
	const {container} = render(
		<Provider store={store}>
			<MainPanelContextProvider
				showSelectionInfo
				panelPosition={panelPosition}
			>
				<MainPanelContainer>
					<Content />
				</MainPanelContainer>
			</MainPanelContextProvider>
		</Provider>,
	);
	const isCollapsed = () =>
		container.querySelector(".ms3-panel-container--empty") !== null;
	const select = (payload: string | null) =>
		act(() => {
			store.dispatch({type: "select", payload});
		});
	return {isCollapsed, select, states};
}

afterEach(() => {
	cleanup();
	holdSize.mockReset();
	holdSize.mockImplementation(() => () => {});
});

describe("MainPanelContainer", () => {
	it.each([
		["left", "right"],
		["below", "top"],
	] as const)(
		"holds the map before a panel docked %s opens",
		(panelPosition, anchor) => {
			const {isCollapsed, select} = setup(null, panelPosition);
			expect(isCollapsed()).toBe(true);

			let collapsedOnHold: boolean | undefined;
			holdSize.mockImplementation(() => {
				collapsedOnHold = isCollapsed();
				return () => {};
			});
			select("place");
			expect(holdSize).toHaveBeenCalledExactlyOnceWith(
				[0, 0],
				anchor,
				undefined,
			);
			// The map has a frame of its own to highlight the place.
			expect(collapsedOnHold).toBe(true);
			expect(isCollapsed()).toBe(false);
		},
	);

	it("opens at once with an initial selection and closes at once", () => {
		const {isCollapsed, select, states} = setup("place", "left");
		expect(states).not.toContain(true);
		expect(isCollapsed()).toBe(false);
		expect(holdSize).not.toHaveBeenCalled();

		states.length = 0;
		select(null);
		expect(states).not.toContain(false);
		expect(isCollapsed()).toBe(true);
		expect(holdSize).not.toHaveBeenCalled();
	});
});
