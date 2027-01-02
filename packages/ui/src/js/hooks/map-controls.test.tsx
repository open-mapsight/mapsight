import {act, cleanup, renderHook} from "@testing-library/react";
import {afterEach, describe, expect, it, vi} from "vitest";

import {set, unset} from "@mapsight/core/lib/base/actions";
import {
	setData,
	updateFeatureProperty,
	updateFeatures,
} from "@mapsight/core/lib/feature-sources/actions";
import {
	animate,
	fitMapViewToLayerSourceExtent,
} from "@mapsight/core/lib/map/actions";

import {MapHookProvider, createMapHookStore} from "./__tests__/map-hook-store";
import useFeatureSelection from "./useFeatureSelection";
import useFeatureSourceActions from "./useFeatureSourceActions";
import useMapActions from "./useMapActions";
import useMapInteraction from "./useMapInteraction";
import useMapSelector from "./useMapSelector";

afterEach(cleanup);

function setup<T>(hook: () => T) {
	const store = createMapHookStore({
		map: {
			layers: {canals: {options: {opacity: 1, visible: true}}},
			interactions: {pen: {options: {active: false}}},
		},
		inset: {layers: {canals: {type: "Vector"}}},
		featureSelections: {
			select: {features: ["A"]},
			highlight: {features: []},
		},
	});
	const dispatch = vi.spyOn(store, "dispatch");
	return {
		store,
		dispatch,
		...renderHook(hook, {
			wrapper: ({children}) => (
				<MapHookProvider store={store}>{children}</MapHookProvider>
			),
		}),
	};
}

describe("custom map controls", () => {
	it("reads the current state and updates just the specified layer option", () => {
		const {result, store} = setup(() => ({
			actions: useMapActions<"canals">(),
			opacity: useMapSelector((s) => s.layers.canals?.options?.opacity),
		}));
		const actions = result.current.actions;
		expect(result.current.opacity).toBe(1);
		act(() => actions.setLayerOption("canals", "opacity", 0.25));
		expect(result.current.opacity).toBe(0.25);
		expect(result.current.actions).toBe(actions);
		expect(store.getState().map).toMatchObject({
			layers: {canals: {options: {visible: true}}},
		});
	});

	it("routes camera and style operations to a named map and ignores removed layers", () => {
		const {result, store, dispatch} = setup(() => useMapActions("inset"));
		const {
			animate: move,
			fitLayer,
			setLayerOption,
			setLayerStyle,
		} = result.current;
		move({zoom: 14});
		expect(dispatch).toHaveBeenLastCalledWith(animate("inset", {zoom: 14}));
		fitLayer("canals", {maxZoom: 16});
		expect(dispatch).toHaveBeenLastCalledWith(
			fitMapViewToLayerSourceExtent("inset", "canals", {maxZoom: 16}),
		);
		setLayerOption("canals", "zIndex", 4);
		setLayerStyle("canals", "night");
		expect(store.getState().inset).toMatchObject({
			layers: {canals: {options: {zIndex: 4, style: "night"}}},
		});
		store.dispatch(unset(["inset", "layers", "canals"]));
		dispatch.mockClear();
		setLayerOption("canals", "zIndex", 1);
		setLayerStyle("canals", "day");
		fitLayer("canals");
		expect(dispatch).not.toHaveBeenCalled();
	});

	it("selects, follows external changes and clears only the chosen selection", () => {
		const {result, store} = setup(() => useFeatureSelection());
		const {select, clear} = result.current;
		expect(result.current.selectedId).toBe("A");
		act(() => select("B"));
		expect(result.current.selectedId).toBe("B");
		act(() => {
			store.dispatch(
				set(["featureSelections", "select", "features"], ["C"]),
			);
		});
		expect(result.current.selectedId).toBe("C");
		expect(result.current.select).toBe(select);
		act(clear);
		expect(result.current.selectedId).toBeUndefined();
		expect(store.getState().featureSelections).toEqual({
			select: {features: []},
			highlight: {features: []},
		});
	});

	it("routes feature edits to the bound source and controller", () => {
		const {result, dispatch, rerender} = setup(() =>
			useFeatureSourceActions<{reserved: boolean}>("desks", "booking"),
		);
		const edits = result.current;
		edits.updateFeatureProperty("A1", "reserved", true);
		expect(dispatch).toHaveBeenLastCalledWith(
			updateFeatureProperty(
				"booking",
				"desks",
				"A1",
				"reserved",
				true,
				undefined,
			),
		);
		edits.updateFeatures([]);
		expect(dispatch).toHaveBeenLastCalledWith(
			updateFeatures("booking", "desks", []),
		);
		edits.setData({features: []});
		expect(dispatch).toHaveBeenLastCalledWith(
			setData("booking", "desks", {features: []}),
		);
		rerender();
		expect(result.current).toBe(edits);
	});

	it("toggles an interaction without recreating a removed one", () => {
		const {result, store, dispatch} = setup(() => useMapInteraction("pen"));
		const [active, setActive] = result.current;
		expect(active).toBe(false);
		act(() => setActive(true));
		expect(result.current[0]).toBe(true);
		act(() => {
			store.dispatch(unset(["map", "interactions", "pen"]));
		});
		dispatch.mockClear();
		act(() => setActive(true));
		expect(result.current[0]).toBe(false);
		expect(dispatch).not.toHaveBeenCalled();
	});
});
