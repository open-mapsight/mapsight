import {Provider} from "react-redux";

import {configureStore} from "@reduxjs/toolkit";
import {act, cleanup, fireEvent, render, screen} from "@testing-library/react";
import {afterEach, expect, it, vi} from "vitest";

import {deselectAll} from "@mapsight/core/lib/feature-selections/actions";

import {VIEW_DESKTOP, VIEW_MOBILE} from "../../config/constants/app";
import {FEATURE_SELECTIONS} from "../../config/constants/controllers";
import type {MapsightUiFeature} from "../../types";
import DistanceLabel from "../distance-label/DistanceLabel";
import {useFeatureListContext} from "./context";
import FeatureList from "./index";

type MockFeatureListState = {
	features: MapsightUiFeature[];
	filteredFeatures: MapsightUiFeature[];
	featureCount: number;
};

let mockFeatureListState: MockFeatureListState = {
	features: [],
	filteredFeatures: [],
	featureCount: 0,
};

vi.mock("./hooks/useFeatureListFeatureSource", () => ({default: () => ({})}));
vi.mock("./hooks/useFeatureListState", () => ({
	default: () => mockFeatureListState,
}));
afterEach(() => {
	cleanup();
	mockFeatureListState = {
		features: [],
		filteredFeatures: [],
		featureCount: 0,
	};
});

function HostLabel() {
	return null;
}

function DeselectControl() {
	const {deselectFeature} = useFeatureListContext();
	return <button onClick={deselectFeature}>Deselect</button>;
}

it.each([undefined, "preselect"] as const)(
	"deselects the configured selection group (%s), defaulting to select",
	(selectionBehaviorSelection) => {
		const initialState = {
			app: {
				view: VIEW_DESKTOP,
				list: {selectionBehaviorSelection},
			},
		};
		const reducer = vi.fn(
			(state: typeof initialState = initialState) => state,
		);
		const store = configureStore({reducer});
		render(
			<Provider store={store}>
				<FeatureList
					contentAs={DeselectControl}
					headerAs={() => null}
					footerAs={() => null}
					autoloadFeatureSource={false}
				/>
			</Provider>,
		);
		fireEvent.click(screen.getByRole("button", {name: "Deselect"}));
		expect(reducer).toHaveBeenLastCalledWith(
			expect.anything(),
			deselectAll(
				FEATURE_SELECTIONS,
				selectionBehaviorSelection ?? "select",
			),
		);
	},
);

it("shares its existing view read without changing context on unrelated updates", () => {
	const initialState = {
		app: {view: VIEW_DESKTOP, list: {}, counter: 0},
	};
	const store = configureStore({
		reducer: (
			state: typeof initialState = initialState,
			action: {type: string},
		) => {
			if (action.type === "unrelated") {
				return {
					...state,
					app: {...state.app, counter: state.app.counter + 1},
				};
			}
			if (action.type === "mobile") {
				return {...state, app: {...state.app, view: VIEW_MOBILE}};
			}
			return state;
		},
	});
	const contexts: ReturnType<typeof useFeatureListContext>[] = [];
	function Content() {
		const context = useFeatureListContext();
		contexts.push(context);
		return <output>{context.view}</output>;
	}
	render(
		<Provider store={store}>
			<FeatureList
				contentAs={Content}
				headerAs={() => null}
				footerAs={() => null}
				autoloadFeatureSource={false}
			/>
		</Provider>,
	);
	expect(contexts).toHaveLength(1);
	expect(contexts[0]!.view).toBe(VIEW_DESKTOP);
	act(() => {
		store.dispatch({type: "unrelated"});
	});
	expect(contexts).toHaveLength(1);
	act(() => {
		store.dispatch({type: "mobile"});
	});
	expect(contexts).toHaveLength(2);
	expect(contexts[1]!.view).toBe(VIEW_MOBILE);
});

it.each([
	["off by default", {}, undefined, null],
	[
		"on via the list UI option",
		{distanceLabel: true},
		undefined,
		DistanceLabel,
	],
	["off when the prop is null", {distanceLabel: true}, null, null],
	[
		"the prop component when both are set",
		{distanceLabel: true},
		HostLabel,
		HostLabel,
	],
] as const)(
	"passes item distance labels: %s",
	(_name, list, itemDistanceLabelAs, expected) => {
		const store = configureStore({
			reducer: () => ({app: {view: VIEW_DESKTOP, list}}),
		});
		const seen: unknown[] = [];
		function Content() {
			seen.push(useFeatureListContext().itemProps.distanceLabelAs);
			return null;
		}
		render(
			<Provider store={store}>
				<FeatureList
					contentAs={Content}
					headerAs={() => null}
					footerAs={() => null}
					autoloadFeatureSource={false}
					{...(itemDistanceLabelAs !== undefined
						? {itemDistanceLabelAs}
						: {})}
				/>
			</Provider>,
		);
		expect(seen.at(-1)).toBe(expected);
	},
);

function makeFeatureWithListInfo(
	id: string,
	listInformation: string | undefined,
	onRead?: () => void,
): MapsightUiFeature {
	const properties: MapsightUiFeature["properties"] = {id, name: id};
	Object.defineProperty(properties, "listInformation", {
		enumerable: true,
		get() {
			onRead?.();
			return listInformation;
		},
	});
	return {
		id,
		type: "Feature",
		geometry: {type: "Point", coordinates: [0, 0]},
		properties,
	};
}

it("memoizes showVaryingListInfoOnly scans and updates when features change", () => {
	let listInfoReads = 0;
	const onRead = () => {
		listInfoReads += 1;
	};
	const uniformFeatures = [
		makeFeatureWithListInfo("a", "same", onRead),
		makeFeatureWithListInfo("b", "same", onRead),
	];
	mockFeatureListState = {
		features: uniformFeatures,
		filteredFeatures: uniformFeatures,
		featureCount: uniformFeatures.length,
	};

	const initialState = {
		app: {
			view: VIEW_DESKTOP,
			list: {showVaryingListInfoOnly: true},
		},
	};
	const store = configureStore({
		reducer: (
			state: typeof initialState = initialState,
			action: {type: string},
		) => {
			if (action.type === "mobile") {
				return {...state, app: {...state.app, view: VIEW_MOBILE}};
			}
			if (action.type === "disableVaryingOnly") {
				return {
					...state,
					app: {
						...state.app,
						list: {showVaryingListInfoOnly: false},
					},
				};
			}
			if (action.type === "enableVaryingOnly") {
				return {
					...state,
					app: {
						...state.app,
						list: {showVaryingListInfoOnly: true},
					},
				};
			}
			return state;
		},
	});

	const seen: boolean[] = [];
	function Content() {
		seen.push(useFeatureListContext().showFeatureListInfo);
		return null;
	}

	const {rerender} = render(
		<Provider store={store}>
			<FeatureList
				contentAs={Content}
				headerAs={() => null}
				footerAs={() => null}
				autoloadFeatureSource={false}
			/>
		</Provider>,
	);

	// Uniform listInformation hides the info column when showVaryingListInfoOnly is true.
	expect(seen.at(-1)).toBe(false);
	const readsAfterInitial = listInfoReads;
	expect(readsAfterInitial).toBeGreaterThan(0);

	// Re-rendering without changing state.features (e.g., view switch) reuses memoized result.
	act(() => {
		store.dispatch({type: "mobile"});
	});
	expect(seen.at(-1)).toBe(false);
	expect(listInfoReads).toBe(readsAfterInitial);

	// Disabling showVaryingListInfoOnly shows the info column without rescanning features.
	act(() => {
		store.dispatch({type: "disableVaryingOnly"});
	});
	expect(seen.at(-1)).toBe(true);
	expect(listInfoReads).toBe(readsAfterInitial);

	// Re-enabling showVaryingListInfoOnly with varying features shows the info column.
	const varyingFeatures = [
		makeFeatureWithListInfo("a", "first", onRead),
		makeFeatureWithListInfo("b", "second", onRead),
	];
	mockFeatureListState = {
		features: varyingFeatures,
		filteredFeatures: varyingFeatures,
		featureCount: varyingFeatures.length,
	};
	act(() => {
		store.dispatch({type: "enableVaryingOnly"});
	});
	expect(seen.at(-1)).toBe(true);
	expect(listInfoReads).toBeGreaterThan(readsAfterInitial);

	// Empty filteredFeatures hides the info column even when base features vary.
	mockFeatureListState = {
		features: varyingFeatures,
		filteredFeatures: [],
		featureCount: 0,
	};
	rerender(
		<Provider store={store}>
			<FeatureList
				contentAs={Content}
				headerAs={() => null}
				footerAs={() => null}
				autoloadFeatureSource={false}
			/>
		</Provider>,
	);
	expect(seen.at(-1)).toBe(false);
});
