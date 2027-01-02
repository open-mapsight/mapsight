import {Provider, useSelector} from "react-redux";

import {configureStore} from "@reduxjs/toolkit";
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {removeFrom} from "@mapsight/core/lib/base/actions";

import {FEATURE_SELECTIONS} from "../../config/constants/controllers";
import {FEATURE_SELECTION_SELECT} from "../../config/feature/selections";
import {setDocumentLanguage} from "../../helpers/i18n";
import FeatureSelectionSheet from "./index";

const scheduleMapViewportSync = vi.fn();
const syncMapViewport = vi.fn();
const viewportSync = vi.fn();
const holdMapSize = vi.fn();

vi.mock("../../hooks/useHoldMapSizeDuringTransition", () => ({
	default: (_ref: unknown, _side: string, options: unknown) =>
		holdMapSize(options),
}));

vi.mock("../../hooks/useMapViewportSync", () => ({
	default: (options: unknown) => {
		viewportSync(options);
		return {
			syncMapViewport,
			scheduleMapViewportSync,
			dismissSelection: vi.fn(),
		};
	},
}));

vi.mock("../../store/selectors", () => ({
	selectedFeatureSelector: (state: {features: (typeof place)[]}) =>
		state.features[0] ?? null,
	featureSelectionInfoUiOptionsSelector: (state: {
		app: {featureSelectionInfo: object};
	}) => state.app.featureSelectionInfo,
}));

vi.mock("../feature-selection-info", () => ({
	default: ({
		feature,
		landmark,
	}: {
		feature: {properties: {name: string}};
		landmark: boolean;
	}) => (
		<div data-landmark={String(landmark)}>
			<h3>{feature.properties.name}</h3>
			<button type="button">Informationsdialog schließen</button>
		</div>
	),
}));

const place = {
	id: "place",
	type: "Feature" as const,
	geometry: null,
	properties: {name: "Stadtbibliothek"},
};

const secondPlace = {
	id: "second-place",
	type: "Feature" as const,
	geometry: null,
	properties: {name: "Rathaus"},
};

type TestState = {
	features: (typeof place)[];
	app: {featureSelectionInfo: object};
};

function createTestStore(
	initialFeatures: (typeof place)[] = [place],
	featureSelectionInfo: object = {},
) {
	const dispatched: unknown[] = [];
	const initialState: TestState = {
		features: initialFeatures,
		app: {featureSelectionInfo},
	};
	const store = configureStore({
		reducer: (state: TestState = initialState, action): TestState => {
			dispatched.push(action);
			if (action.type === "setFeatures") {
				return {
					...state,
					features: (action as unknown as {payload: (typeof place)[]})
						.payload,
				};
			}
			if (action.type.includes("REMOVE_FROM")) {
				const element = (
					action as unknown as {
						element?: string;
					}
				).element;
				return {
					...state,
					features: state.features.filter(
						(item) => item.id !== element,
					),
				};
			}
			return state;
		},
	});
	return {store, dispatched};
}

function setup(
	feature: typeof place | null = place,
	featureSelectionInfo: object = {},
) {
	const {store, dispatched} = createTestStore(
		feature ? [feature] : [],
		featureSelectionInfo,
	);
	const rendered = render(
		<Provider store={store}>
			<FeatureSelectionSheet />
		</Provider>,
	);
	return {...rendered, store, dispatched};
}

describe("FeatureSelectionSheet", () => {
	beforeEach(() => {
		setDocumentLanguage("de");
		window.innerHeight = 800;
	});

	afterEach(() => {
		cleanup();
		document.body.replaceChildren();
		scheduleMapViewportSync.mockReset();
		syncMapViewport.mockReset();
		viewportSync.mockReset();
		holdMapSize.mockReset();
	});

	it("renders nothing without a selected feature", () => {
		const {container} = setup(null);
		expect(container.innerHTML).toBe("");
	});

	it("holds the map before it opens, but opens and closes at once otherwise", () => {
		const {store, unmount} = setup(null);
		holdMapSize.mockReset();
		act(() => {
			store.dispatch({type: "setFeatures", payload: [place]});
		});
		expect(holdMapSize.mock.calls[0]).toEqual([
			{opening: true, mounted: false},
		]);
		expect(holdMapSize).toHaveBeenLastCalledWith({
			opening: false,
			mounted: true,
		});

		holdMapSize.mockReset();
		act(() => {
			store.dispatch({type: "setFeatures", payload: []});
		});
		expect(holdMapSize.mock.calls[0]).toEqual([
			{opening: false, mounted: false},
		]);
		unmount();

		holdMapSize.mockReset();
		setup();
		expect(holdMapSize.mock.calls[0]).toEqual([
			{opening: false, mounted: true},
		]);
	});

	it("opens at half the viewport and names the region after the feature", () => {
		setup();
		const region = screen.getByRole("region", {name: "Stadtbibliothek"});
		expect(region.style.height).toBe("400px");
		const separator = screen.getByRole("separator", {
			name: "Höhe der Objektdetails ändern",
		});
		expect(separator.getAttribute("aria-valuetext")).toBe(
			"50 % der Fensterhöhe",
		);
		// The details keep their heading and close button, without a nested landmark.
		expect(
			screen.getByRole("heading", {name: "Stadtbibliothek"}),
		).toBeTruthy();
		expect(
			region
				.querySelector("[data-landmark]")
				?.getAttribute("data-landmark"),
		).toBe("false");
		expect(
			screen.getAllByRole("button", {name: /schließen/i}),
		).toHaveLength(1);
	});

	it("moves between snaps with the handle keys and schedules one viewport sync without untracked rAF", () => {
		const raf = vi.spyOn(window, "requestAnimationFrame");
		const {unmount} = setup();
		raf.mockClear();

		const separator = screen.getByRole("separator");
		fireEvent.keyDown(separator, {key: "ArrowUp"});
		expect(separator.getAttribute("aria-valuetext")).toBe(
			"80 % der Fensterhöhe",
		);
		expect(scheduleMapViewportSync).toHaveBeenCalledTimes(1);
		expect(syncMapViewport).not.toHaveBeenCalled();
		expect(raf).not.toHaveBeenCalled();

		fireEvent.keyDown(separator, {key: "Home"});
		expect(separator.getAttribute("aria-valuetext")).toBe(
			"50 % der Fensterhöhe",
		);
		expect(scheduleMapViewportSync).toHaveBeenCalledTimes(2);

		unmount();
		expect(syncMapViewport).not.toHaveBeenCalled();
		raf.mockRestore();
	});

	it("uses configured fractions of the viewport and clamps extreme values", () => {
		const {unmount} = setup(place, {bottomSheetSnaps: [0.9, 0.6]});
		const region = screen.getByRole("region", {name: "Stadtbibliothek"});
		expect(region.style.height).toBe("480px");
		fireEvent.keyDown(screen.getByRole("separator"), {key: "End"});
		expect(region.style.height).toBe("720px");
		unmount();

		const tiny = setup(place, {bottomSheetSnaps: [0.0001]});
		expect(
			screen.getByRole("region", {name: "Stadtbibliothek"}).style.height,
		).toBe("120px");
		tiny.unmount();

		setup(place, {bottomSheetSnaps: [1]});
		expect(
			screen.getByRole("region", {name: "Stadtbibliothek"}).style.height,
		).toBe("720px");
	});

	it("clamps snap heights to the parent container minus non-map siblings", () => {
		const {store} = createTestStore([place], {
			bottomSheetSnaps: [0.5, 0.8],
		});
		const setContainerMetrics = (node: HTMLDivElement | null) => {
			if (!node) return;
			Object.defineProperty(node, "clientHeight", {
				configurable: true,
				value: 548,
			});
		};
		const setTitleMetrics = (node: HTMLDivElement | null) => {
			if (!node) return;
			node.getBoundingClientRect = () => ({height: 48}) as DOMRect;
		};

		render(
			<Provider store={store}>
				<div ref={setContainerMetrics} className="ms3-main-container">
					<div ref={setTitleMetrics} className="ms3-title-bar" />
					<div className="ms3-map-row" />
					<FeatureSelectionSheet />
				</div>
			</Provider>,
		);

		// 548 - 48 title bar = 500px available -> 0.5 * 500 = 250px, 0.8 * 500 = 400px
		const region = screen.getByRole("region", {name: "Stadtbibliothek"});
		expect(region.style.height).toBe("250px");
		fireEvent.keyDown(screen.getByRole("separator"), {key: "End"});
		expect(region.style.height).toBe("400px");
	});

	it("recomputes snap bounds when a sibling title bar is added after mount", async () => {
		const {store} = createTestStore([place], {
			bottomSheetSnaps: [0.5, 0.8],
		});
		const setContainerMetrics = (node: HTMLDivElement | null) => {
			if (!node) return;
			Object.defineProperty(node, "clientHeight", {
				configurable: true,
				value: 400,
			});
		};
		const setTitleMetrics = (node: HTMLDivElement | null) => {
			if (!node) return;
			node.getBoundingClientRect = () => ({height: 100}) as DOMRect;
		};

		const view = (showTitle: boolean) => (
			<Provider store={store}>
				<div ref={setContainerMetrics} className="ms3-main-container">
					{showTitle ? (
						<div ref={setTitleMetrics} className="ms3-title-bar" />
					) : null}
					<div className="ms3-map-row" />
					<FeatureSelectionSheet />
				</div>
			</Provider>
		);

		const {rerender} = render(view(false));
		const region = screen.getByRole("region", {name: "Stadtbibliothek"});
		fireEvent.keyDown(screen.getByRole("separator"), {key: "End"});
		expect(region.style.height).toBe("320px");

		// Adding a 100px title bar leaves 300px available -> 0.8 * 300 = 240px -> clamped to 220px (300 - 80 map reserve).
		rerender(view(true));
		await waitFor(() => expect(region.style.height).toBe("220px"));
	});

	it("falls back to the map control when the connected opener became disabled", async () => {
		const {store} = createTestStore([]);
		render(
			<Provider store={store}>
				<div className="ms3-wrapper">
					<button type="button">Opener</button>
					<div
						className="ms3-map-target"
						tabIndex={-1}
						role="region"
						aria-label="Karte"
					/>
					<FeatureSelectionSheet />
				</div>
			</Provider>,
		);

		const opener = screen.getByRole<HTMLButtonElement>("button", {
			name: "Opener",
		});
		opener.focus();
		store.dispatch({type: "setFeatures", payload: [place]});
		await waitFor(() => expect(screen.getByRole("separator")).toBeTruthy());

		opener.disabled = true;
		const separator = screen.getByRole("separator");
		separator.focus();
		fireEvent.keyDown(separator, {key: "Escape"});

		await waitFor(() =>
			expect(document.activeElement).toBe(
				screen.getByRole("region", {name: "Karte"}),
			),
		);
	});

	it("removes only the displayed feature on Escape from the handle", () => {
		const {store, dispatched} = createTestStore([place, secondPlace]);
		render(
			<Provider store={store}>
				<FeatureSelectionSheet />
			</Provider>,
		);
		expect(viewportSync).toHaveBeenCalledWith(
			expect.objectContaining({
				isOpen: true,
				syncKey: "place",
				clearSelectionsOnDismiss: false,
			}),
		);

		fireEvent.keyDown(screen.getByRole("separator"), {key: "Escape"});
		expect(dispatched).toContainEqual(
			removeFrom(
				[FEATURE_SELECTIONS, FEATURE_SELECTION_SELECT, "features"],
				"place",
			),
		);
		// The second selected feature remains open and resets to the first snap.
		expect(screen.getByRole("region", {name: "Rathaus"})).toBeTruthy();
	});

	it("restores focus to the opener across feature changes when dismissed from the handle", async () => {
		const {store} = createTestStore([]);
		function Harness() {
			const hasFeature = useSelector(
				(state: {features: (typeof place)[]}) =>
					state.features.length > 0,
			);
			return (
				<div className="ms3-wrapper">
					<button
						type="button"
						onClick={() =>
							store.dispatch({
								type: "setFeatures",
								payload: [place],
							})
						}
					>
						Open details
					</button>
					<div
						className="ms3-map-target"
						tabIndex={-1}
						role="region"
						aria-label="Karte"
					/>
					{hasFeature ? (
						<FeatureSelectionSheet />
					) : (
						<FeatureSelectionSheet />
					)}
				</div>
			);
		}
		render(
			<Provider store={store}>
				<Harness />
			</Provider>,
		);

		const opener = screen.getByRole("button", {name: "Open details"});
		opener.focus();
		fireEvent.click(opener);

		const separator = screen.getByRole("separator");
		separator.focus();
		fireEvent.keyDown(separator, {key: "ArrowUp"});
		expect(
			screen.getByRole("region", {name: "Stadtbibliothek"}).style.height,
		).toBe("640px");

		// Switch feature while open: resets snap to smallest and preserves opener.
		store.dispatch({type: "setFeatures", payload: [secondPlace]});
		await waitFor(() =>
			expect(
				screen.getByRole("region", {name: "Rathaus"}).style.height,
			).toBe("400px"),
		);

		const nextSeparator = screen.getByRole("separator");
		nextSeparator.focus();
		fireEvent.keyDown(nextSeparator, {key: "Escape"});
		await waitFor(() => expect(document.activeElement).toBe(opener));
	});

	it("returns focus to the opener, but lets Tab leave in page order", async () => {
		const {store} = createTestStore([]);
		render(
			<Provider store={store}>
				<button type="button">Next place</button>
				<FeatureSelectionSheet />
				<a href="#imprint">Imprint</a>
			</Provider>,
		);
		const opener = screen.getByRole("button", {name: "Next place"});
		opener.focus();
		act(() => {
			store.dispatch({type: "setFeatures", payload: [place]});
		});

		const close = await screen.findByRole("button", {
			name: "Informationsdialog schließen",
		});
		close.focus();
		const isLeftToTheBrowser = fireEvent.keyDown(close, {key: "Tab"});
		expect(isLeftToTheBrowser).toBe(true);

		const separator = screen.getByRole("separator");
		separator.focus();
		fireEvent.keyDown(separator, {key: "Escape"});
		await waitFor(() => expect(document.activeElement).toBe(opener));
	});

	it("falls back to the map control when closing from the handle and the opener disappeared", async () => {
		const {store} = createTestStore([]);
		render(
			<Provider store={store}>
				<div className="ms3-wrapper">
					<button type="button">Transient opener</button>
					<div
						className="ms3-map-target"
						tabIndex={-1}
						role="region"
						aria-label="Karte"
					/>
					<FeatureSelectionSheet />
				</div>
			</Provider>,
		);

		const opener = screen.getByRole("button", {name: "Transient opener"});
		opener.focus();
		store.dispatch({type: "setFeatures", payload: [place]});
		await waitFor(() => expect(screen.getByRole("separator")).toBeTruthy());

		opener.remove();
		const separator = screen.getByRole("separator");
		separator.focus();
		fireEvent.keyDown(separator, {key: "Escape"});

		await waitFor(() =>
			expect(document.activeElement).toBe(
				screen.getByRole("region", {name: "Karte"}),
			),
		);
	});

	it("uses the generic label for features without a name", () => {
		setup({...place, properties: {name: ""}});
		expect(
			screen.getByRole("region", {name: "Objektdetails"}),
		).toBeTruthy();
	});
});
