import type {ComponentType, ReactNode} from "react";
import {Provider} from "react-redux";

import View from "ol/View";

import {MapsightRuntimeProvider} from "@mapsight/ui-headless/runtime/react";
import {createMapsightRuntimeScope} from "@mapsight/ui-headless/runtime/ssr-context";
import {configureStore} from "@reduxjs/toolkit";
import {act, cleanup, fireEvent, render, screen} from "@testing-library/react";
import {afterEach, beforeEach, describe, expect, it} from "vitest";

import type {ViewProjectionState} from "@mapsight/core/lib/spatial-navigation/engine";

import {VIEW_DESKTOP} from "../../config/constants/app";
import {
	FEATURE_LIST,
	FEATURE_SELECTIONS,
	FEATURE_SOURCES,
	MAP,
} from "../../config/constants/controllers";
import {
	FEATURE_SELECTION_HIGHLIGHT,
	FEATURE_SELECTION_PRESELECT,
	FEATURE_SELECTION_SELECT,
} from "../../config/feature/selections";
import {setDocumentLanguage} from "../../helpers/i18n";
import type {MapsightUiFeature} from "../../types";
import SpatialNavigationControl, {type SpatialViewSnapshot} from "./index";

/** 0.0001° per pixel around (10, 52): 0.01° = 100 px. */
const BASE_VIEW: ViewProjectionState = {
	center: [10, 52],
	resolution: 0.0001,
	rotation: 0,
	size: [400, 300],
};

function stop(
	id: string,
	name: string,
	coordinates: [number, number],
): MapsightUiFeature {
	return {
		type: "Feature",
		id,
		geometry: {type: "Point", coordinates},
		properties: {id, name},
	};
}

const STOPS = [
	stop("central", "Central Station", [10, 52]),
	stop("east-gate", "East Gate", [10.01, 52.001]),
	stop("far-east", "Far East", [10.018, 52]),
	stop("north-hill", "North Hill", [10.0005, 52.01]),
	stop("market-b", "Market Square B", [9.99, 51.998]),
	stop("market-a", "Market Square A", [9.99, 51.998]),
	stop("south-pier", "South Pier", [9.999, 51.988]),
];

type TestAction = {
	type: string;
	value?: unknown;
	payload?: TestAction[];
	meta?: {batch?: boolean; path?: Array<string | number>};
	features?: MapsightUiFeature[];
	visible?: boolean;
};

function setIn(
	state: Record<string, unknown>,
	[head, ...rest]: Array<string | number>,
	value: unknown,
): Record<string, unknown> {
	const key = String(head);
	return {
		...state,
		[key]: rest.length
			? setIn((state[key] as Record<string, unknown>) ?? {}, rest, value)
			: value,
	};
}

function makeStore(features = STOPS) {
	const initial: Record<string, unknown> = {
		app: {view: VIEW_DESKTOP, list: {}},
		[FEATURE_SELECTIONS]: {
			[FEATURE_SELECTION_SELECT]: {features: []},
			[FEATURE_SELECTION_PRESELECT]: {features: []},
			[FEATURE_SELECTION_HIGHLIGHT]: {features: ["central"]},
		},
		[FEATURE_SOURCES]: {
			stops: {data: {type: "FeatureCollection", features}},
		},
		otherSources: {
			stops: {
				data: {
					type: "FeatureCollection",
					features: features.slice(0, 2),
				},
			},
		},
		[FEATURE_LIST]: {featureSource: "stops"},
		[MAP]: {layers: {stops: {options: {visible: true}}}},
	};
	const reducer = (
		state: Record<string, unknown> = initial,
		action: TestAction,
	): Record<string, unknown> => {
		if (action.meta?.batch && action.payload) {
			return action.payload.reduce(reducer, state);
		}
		if (action.type === "MAPSIGHT_SET" && action.meta?.path) {
			return setIn(state, action.meta.path, action.value);
		}
		if (action.type === "test/features") {
			return setIn(
				state,
				[FEATURE_SOURCES, "stops", "data", "features"],
				action.features,
			);
		}
		if (action.type === "test/layer") {
			return setIn(
				state,
				[MAP, "layers", "stops", "options", "visible"],
				action.visible,
			);
		}
		return state;
	};
	const store = configureStore({
		reducer: reducer as never,
		middleware: (getDefault) =>
			getDefault({serializableCheck: false, immutableCheck: false}),
	});
	const {center, resolution, size} = BASE_VIEW;
	const olView = new View({
		center: [...center],
		resolution,
		projection: "EPSG:4326",
	});
	const map = {getView: () => olView, getSize: () => size};
	return Object.assign(store, {
		getController: () => ({getMap: () => map}),
	});
}

type Store = ReturnType<typeof makeStore>;

function selection(store: Store, name: string) {
	return (
		store.getState() as Record<string, Record<string, {features: string[]}>>
	)[FEATURE_SELECTIONS]![name]!.features;
}

let view: SpatialViewSnapshot | null;

function text(element: Element | null) {
	return (element?.textContent ?? "").replace(/\s+/g, " ").trim();
}

function setup(
	props: Partial<Parameters<typeof SpatialNavigationControl>[0]> = {},
	features = STOPS,
	wrapper?: ComponentType<{children: ReactNode}>,
) {
	const store = makeStore(features);
	const result = render(
		<Provider store={store}>
			<input aria-label="Outside" />
			<SpatialNavigationControl
				featureSourceId="stops"
				layerId="stops"
				getViewState={() => view}
				{...props}
			/>
		</Provider>,
		{wrapper},
	);
	const main = result.container.querySelector<HTMLButtonElement>(
		".ms3-spatial-nav__current",
	)!;
	const group =
		result.container.querySelector<HTMLElement>(".ms3-spatial-nav")!;
	const status = screen.getByRole("status");
	main.focus();
	const press = (key: string, init: Partial<KeyboardEventInit> = {}) =>
		act(() => {
			fireEvent.keyDown(document.activeElement!, {key, ...init});
		});
	return {store, main, group, status, press, ...result};
}

beforeEach(() => {
	setDocumentLanguage("en");
	view = {view: BASE_VIEW, projection: "EPSG:4326"};
});
afterEach(() => {
	cleanup();
	setDocumentLanguage("de");
});

describe("SpatialNavigationControl", () => {
	it("renders a labelled group with one tab stop and a polite status region", () => {
		const {group, main, status} = setup();
		expect(screen.getByRole("group", {name: "Explore by direction"})).toBe(
			group,
		);
		expect(text(main)).toContain(
			"Start at the stop nearest to the map centre",
		);
		expect(text(group)).toContain("7 visible stops");
		expect(status.getAttribute("aria-live")).toBe("polite");
		const tabbable = [...group.querySelectorAll("button")].filter(
			(button) => button.tabIndex >= 0,
		);
		expect(tabbable).toEqual([main]);
		expect(
			screen
				.getByRole("button", {name: "Move east"})
				.getAttribute("tabindex"),
		).toBe("-1");
	});

	it("starts at the nearest stop and moves east with the arrow key", () => {
		const {store, main, group, status, press} = setup();
		press("Home");
		expect(text(status)).toContain(
			"Central Station: nearest visible stop, at the map centre. 7 visible stops.",
		);
		press("ArrowRight");
		expect(selection(store, FEATURE_SELECTION_PRESELECT)).toEqual([
			"east-gate",
		]);
		// The stale mouse highlight follows the cursor, so the map marks it.
		expect(selection(store, FEATURE_SELECTION_HIGHLIGHT)).toEqual([
			"east-gate",
		]);
		expect(selection(store, FEATURE_SELECTION_SELECT)).toEqual([]);
		expect(group.getAttribute("data-ms3-spatial-nav-current")).toBe(
			"east-gate",
		);
		expect(text(status)).toMatch(
			/^East Gate: 690 m east of Central Station\. 7 visible stops\.$/,
		);
		expect(text(main)).toContain("Current stop: East Gate");
		expect(document.activeElement).toBe(main);
	});

	it("only clears the highlight when marking is turned off", () => {
		const {store, press} = setup({markSelection: null});
		expect(selection(store, FEATURE_SELECTION_HIGHLIGHT)).toEqual([
			"central",
		]);
		press("Home");
		press("ArrowRight");
		expect(selection(store, FEATURE_SELECTION_PRESELECT)).toEqual([
			"east-gate",
		]);
		expect(selection(store, FEATURE_SELECTION_HIGHLIGHT)).toEqual([]);
	});

	it("explains an empty direction and repeats it on the next press", () => {
		const {store, status, press} = setup();
		press("Home");
		press("ArrowRight");
		press("ArrowRight");
		expect(selection(store, FEATURE_SELECTION_PRESELECT)).toEqual([
			"far-east",
		]);
		press("ArrowRight");
		expect(selection(store, FEATURE_SELECTION_PRESELECT)).toEqual([
			"far-east",
		]);
		expect(text(status)).toContain(
			"No visible stop east of Far East. Try another direction.",
		);
		const first = status.textContent;
		press("ArrowRight");
		expect(status.textContent).not.toBe(first);
		expect(status.textContent?.trim()).toBe(first?.trim());
	});

	it("disambiguates coincident stops and steps through them", () => {
		const {store, group, status, press} = setup();
		press("Home");
		press("ArrowLeft");
		expect(selection(store, FEATURE_SELECTION_PRESELECT)).toEqual([
			"market-a",
		]);
		expect(text(status)).toContain(
			"1 of 2 at this location, Page Down for the next.",
		);
		expect(text(group)).toContain(
			"7 visible stops · 1 of 2 at this location",
		);
		press("PageDown");
		expect(selection(store, FEATURE_SELECTION_PRESELECT)).toEqual([
			"market-b",
		]);
		expect(text(status)).toContain(
			"Market Square B. 2 of 2 at this location.",
		);
		fireEvent.click(
			screen.getByRole("button", {name: "Next stop at this location"}),
		);
		expect(selection(store, FEATURE_SELECTION_PRESELECT)).toEqual([
			"market-a",
		]);
		press("ArrowLeft");
		expect(text(status)).toContain(
			"No visible stop west of Market Square A.",
		);
	});

	it("continues from the last position after a filter hides the current stop", () => {
		const {store, main, status, press} = setup();
		press("Home");
		press("ArrowRight");
		act(() => {
			store.dispatch({
				type: "test/features",
				features: STOPS.filter((s) => s.id !== "east-gate"),
			});
		});
		expect(text(status)).toContain(
			"East Gate is no longer visible. Arrow keys continue from its last position; Home starts over from the map centre.",
		);
		expect(text(main)).toContain(
			"East Gate is hidden. Moves continue from its last position.",
		);
		expect(document.activeElement).toBe(main);
		press("ArrowRight");
		expect(selection(store, FEATURE_SELECTION_PRESELECT)).toEqual([
			"far-east",
		]);
		expect(text(status)).toMatch(
			/^Far East: 5\d0 m east of the last position of East Gate\. 6 visible stops\.$/,
		);
	});

	it("starts over from the map centre with Home after filtering", () => {
		const {store, status, press} = setup();
		press("Home");
		press("ArrowRight");
		act(() => {
			store.dispatch({
				type: "test/features",
				features: STOPS.filter((s) => s.id !== "east-gate"),
			});
		});
		press("Home");
		expect(selection(store, FEATURE_SELECTION_PRESELECT)).toEqual([
			"central",
		]);
		expect(text(status)).toBe(
			"Central Station: nearest visible stop, at the map centre. 6 visible stops.",
		);
	});

	it("finds the same stop when Home is pressed again", () => {
		const {store, status, press} = setup(
			{},
			STOPS.filter((s) => s.id.startsWith("market")),
		);
		for (const _press of [1, 2]) {
			press("Home");
			expect(selection(store, FEATURE_SELECTION_PRESELECT)).toEqual([
				"market-a",
			]);
			expect(text(status)).toMatch(
				/^Market Square A: nearest visible stop, \d+ m west of the map centre\. 2 visible stops\./,
			);
		}
	});

	it.each(["ArrowRight", "Home"])(
		"focuses the current stop before %s leaves the stack",
		(key) => {
			const {store, main, press} = setup();
			press("Home");
			press("ArrowLeft");
			const next = screen.getByRole("button", {
				name: "Next stop at this location",
			});
			act(() => next.focus());
			fireEvent.click(next);
			expect(document.activeElement).toBe(next);

			let focusAtMove: Element | null = null;
			const unsubscribe = store.subscribe(() => {
				focusAtMove = document.activeElement;
			});
			press(key);
			unsubscribe();
			expect(focusAtMove).toBe(main);
			expect(document.activeElement).toBe(main);
			expect(next.isConnected).toBe(false);
			press("ArrowRight");
			expect(selection(store, FEATURE_SELECTION_PRESELECT)).toEqual([
				"east-gate",
			]);
		},
	);

	it("keeps focus in the control when filtering removes the stack button", () => {
		const {store, main, press} = setup();
		press("Home");
		press("ArrowLeft");
		act(() =>
			screen
				.getByRole("button", {name: "Next stop at this location"})
				.focus(),
		);
		act(() => {
			store.dispatch({
				type: "test/features",
				features: STOPS.filter((s) => s.id !== "market-b"),
			});
		});
		expect(document.activeElement).toBe(main);
	});

	it("does not announce filter changes while focus is elsewhere", () => {
		const {store, status, press} = setup();
		press("Home");
		press("ArrowRight");
		const before = status.textContent;
		act(() => screen.getByRole("textbox", {name: "Outside"}).focus());
		act(() => {
			store.dispatch({
				type: "test/features",
				features: STOPS.filter((s) => s.id !== "east-gate"),
			});
		});
		expect(status.textContent).toBe(before);
	});

	it("follows the screen on a rotated map", () => {
		view = {
			view: {...BASE_VIEW, rotation: Math.PI / 2},
			projection: "EPSG:4326",
		};
		const {store, status, press} = setup();
		expect(
			screen.getByRole("button", {name: "Move right (towards north)"}),
		).toBeTruthy();
		press("Home");
		press("ArrowRight");
		expect(selection(store, FEATURE_SELECTION_PRESELECT)).toEqual([
			"north-hill",
		]);
		expect(text(status)).toMatch(
			/^North Hill: 1\.1 km north \(right on screen\) of Central Station\./,
		);
	});

	it("can follow the compass instead of the screen", () => {
		view = {
			view: {...BASE_VIEW, rotation: Math.PI / 2},
			projection: "EPSG:4326",
		};
		const {store, press} = setup({directionFrame: "map"});
		press("Home");
		press("ArrowRight");
		expect(selection(store, FEATURE_SELECTION_PRESELECT)).toEqual([
			"east-gate",
		]);
	});

	it("moves with the direction buttons", () => {
		const {store} = setup();
		fireEvent.click(screen.getByRole("button", {name: "Move north"}));
		expect(selection(store, FEATURE_SELECTION_PRESELECT)).toEqual([
			"north-hill",
		]);
	});

	it("opens details through the standard feature selection", () => {
		const {store, main, press} = setup();
		press("Home");
		press("ArrowRight");
		fireEvent.click(main);
		expect(selection(store, FEATURE_SELECTION_SELECT)).toEqual([
			"east-gate",
		]);
		expect(selection(store, FEATURE_SELECTION_PRESELECT)).toEqual([
			"east-gate",
		]);
	});

	it("leaves keys alone outside its buttons and with modifiers", () => {
		const {store, press} = setup();
		act(() => screen.getByRole("textbox", {name: "Outside"}).focus());
		press("ArrowRight");
		press("Home");
		expect(selection(store, FEATURE_SELECTION_PRESELECT)).toEqual([]);
		act(() => {
			document
				.querySelector<HTMLButtonElement>(".ms3-spatial-nav__current")!
				.focus();
		});
		for (const modifier of ["altKey", "ctrlKey", "metaKey", "shiftKey"]) {
			press("ArrowRight", {[modifier]: true});
		}
		expect(selection(store, FEATURE_SELECTION_PRESELECT)).toEqual([]);
		const event = new KeyboardEvent("keydown", {
			key: "ArrowRight",
			bubbles: true,
			cancelable: true,
		});
		act(() => {
			document.activeElement!.dispatchEvent(event);
		});
		expect(event.defaultPrevented).toBe(true);
	});

	it("speaks the language of the app instance instead of the page", () => {
		setDocumentLanguage("de");
		const scope = createMapsightRuntimeScope({language: "en"});
		const {group, main, status, press} = setup({}, STOPS, ({children}) => (
			<MapsightRuntimeProvider scope={scope}>
				{children}
			</MapsightRuntimeProvider>
		));
		expect(screen.getByRole("group", {name: "Explore by direction"})).toBe(
			group,
		);
		expect(text(main)).toBe("Start at the stop nearest to the map centre");
		expect(screen.getByRole("button", {name: "Move east"})).toBeTruthy();
		expect(text(group)).toContain("7 visible stops");
		press("Home");
		expect(text(main)).toBe("Current stop: Central Station");
		press("ArrowUp");
		// Distances of 1 km and more have a decimal separator.
		expect(text(status)).toBe(
			"North Hill: 1.1 km north of Central Station. 7 visible stops.",
		);
		press("ArrowUp");
		expect(text(status)).toBe(
			"No visible stop north of North Hill. Try another direction.",
		);
		press("PageDown");
		expect(text(status)).toBe(
			"North Hill is the only stop at this location.",
		);
		view = null;
		press("ArrowDown");
		expect(text(status)).toBe("The map is not ready yet.");
	});

	it("explores the list source of another feature sources controller", () => {
		const {group} = setup({
			featureSourceId: undefined,
			featureSourcesControllerName: "otherSources",
		});
		expect(text(group)).toContain("2 visible stops");
	});

	it("has no visible stops while the map does not draw the layer", () => {
		const drawLayers = (store: Store, layers: string[]) =>
			act(() => {
				store.dispatch({
					type: "MAPSIGHT_SET",
					meta: {path: [MAP, "visibleLayers"]},
					value: layers,
				});
			});
		const live = setup({getViewState: undefined});
		expect(text(live.group)).toContain("0 visible stops");
		drawLayers(live.store, ["stops"]);
		expect(text(live.group)).toContain("7 visible stops");
		drawLayers(live.store, ["base"]);
		expect(text(live.group)).toContain("0 visible stops");
		drawLayers(live.store, ["base", "stops"]);
		expect(text(live.group)).toContain("7 visible stops");
		// The rendered frame can still list a layer that has just been removed.
		act(() => {
			live.store.dispatch({
				type: "MAPSIGHT_SET",
				meta: {path: [MAP, "layers"]},
				value: {},
			});
		});
		expect(text(live.group)).toContain("0 visible stops");
		cleanup();

		// A custom reader has its own renderer.
		const custom = setup();
		drawLayers(custom.store, []);
		expect(text(custom.group)).toContain("7 visible stops");
	});

	it("reports when the map is not ready or nothing is visible", () => {
		view = null;
		const {status, press, store} = setup();
		press("ArrowUp");
		expect(text(status)).toContain("The map is not ready yet.");
		view = {view: BASE_VIEW, projection: "EPSG:4326"};
		act(() => {
			store.dispatch({type: "test/layer", visible: false});
		});
		press("ArrowUp");
		expect(text(status)).toContain(
			"No stops are visible in the map view. Pan, zoom out or change the filter.",
		);
	});
});
