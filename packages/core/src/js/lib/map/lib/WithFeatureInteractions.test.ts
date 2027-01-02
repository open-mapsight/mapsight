import Feature from "ol/Feature";
import type OlMap from "ol/Map";
import MapBrowserEvent from "ol/MapBrowserEvent";
import Point from "ol/geom/Point";
import type SimpleGeometry from "ol/geom/SimpleGeometry";

import {afterEach, describe, expect, it, vi} from "vitest";

import {set} from "@/lib/base/actions";
import type {FeatureSelectionsState} from "@/lib/feature-selections/selectors";
import {
	HIGHLIGHT_TEST_COORD,
	centerPixel,
	createHighlightTestMap,
} from "@/test/create-highlight-test-map";
import type {EnhancedStore} from "@/types";

import type {FeatureInteractions} from "./WithFeatureInteractions";

const INTERACTION_DISPATCH_DELAY_MS = 10;

async function flushInteractionDispatch() {
	await vi.advanceTimersByTimeAsync(INTERACTION_DISPATCH_DELAY_MS + 5);
}

function getSelectionFeatures(
	store: EnhancedStore,
	selectionId: string,
): Array<string> {
	const selections = store.getState()
		.featureSelections as FeatureSelectionsState;
	return selections[selectionId]?.features ?? [];
}

function getMapCursor(store: EnhancedStore): string | null | undefined {
	const mapState = store.getState().map as {cursor?: string | null};
	return mapState.cursor;
}

function dispatchMapClick(
	map: OlMap,
	pixel: [number, number],
	eventInit?: MouseEventInit,
	omitOriginalEvent = false,
) {
	const [x, y] = pixel;
	const originalEvent = (omitOriginalEvent
		? undefined
		: new MouseEvent("click", {
				clientX: x,
				clientY: y,
				bubbles: true,
				...eventInit,
			})) as unknown as PointerEvent;
	const event = new MapBrowserEvent("click", map, originalEvent, false);
	event.pixel = pixel;
	map.dispatchEvent(event);
}

function setupFeatureInteractionTest(
	featureInteractions?: Partial<FeatureInteractions>,
) {
	const ctx = createHighlightTestMap();
	const {store, map, layer} = ctx;

	const featureA = new Feature({geometry: new Point(HIGHLIGHT_TEST_COORD)});
	featureA.setId("poi-a");
	const featureB = new Feature({geometry: new Point(HIGHLIGHT_TEST_COORD)});
	featureB.setId("poi-b");

	let hitFeature: Feature | null = null;
	const observedHitTolerances: Array<number | undefined> = [];

	map.forEachFeatureAtPixel = (_pixel, callback, options) => {
		observedHitTolerances.push(options?.hitTolerance);
		if (hitFeature) {
			return callback(
				hitFeature,
				layer as never,
				hitFeature.getGeometry() as SimpleGeometry,
			);
		}
		return undefined;
	};

	store.dispatch(
		set(["featureSelections", "selected"], {max: 10, features: []}),
	);
	store.dispatch(
		set(["featureSelections", "uncontrolled"], {
			max: 10,
			features: ["ext-1"],
		}),
	);
	store.dispatch(
		set(
			["map", "layers", "pois", "options", "selections", "mousedown"],
			"selected",
		),
	);

	if (featureInteractions) {
		store.dispatch(
			set(["map", "featureInteractions"], featureInteractions),
		);
	}

	return {
		...ctx,
		featureA,
		featureB,
		observedHitTolerances,
		setHitFeature: (feature: Feature | null) => {
			hitFeature = feature;
		},
	};
}

describe("WithFeatureInteractions option overrides", () => {
	afterEach(() => {
		vi.useRealTimers();
	});

	it("applies Shift+click selectExclusively: false override for multi-select and keeps selections on empty click", async () => {
		vi.useFakeTimers();

		const {store, map, featureA, featureB, setHitFeature} =
			setupFeatureInteractionTest({
				mousedown: {
					selection: "mousedown",
					options: {
						main: true,
						auxiliary: false,
						secondary: false,
						hitTolerance: 5,
						shift: {
							selectExclusively: false,
						},
					},
				},
			});
		const pixel = centerPixel(map);

		// Normal click selects featureA exclusively.
		setHitFeature(featureA);
		dispatchMapClick(map, pixel, {button: 0});
		await flushInteractionDispatch();
		expect(getSelectionFeatures(store, "selected")).toEqual(["poi-a"]);

		// Shift+click on featureB adds featureB instead of replacing featureA.
		setHitFeature(featureB);
		dispatchMapClick(map, pixel, {button: 0, shiftKey: true});
		await flushInteractionDispatch();
		expect(getSelectionFeatures(store, "selected")).toEqual([
			"poi-a",
			"poi-b",
		]);

		// Shift+click on empty space preserves existing selections.
		setHitFeature(null);
		dispatchMapClick(map, pixel, {button: 0, shiftKey: true});
		await flushInteractionDispatch();
		expect(getSelectionFeatures(store, "selected")).toEqual([
			"poi-a",
			"poi-b",
		]);

		// Normal click on featureB replaces all previous selections.
		setHitFeature(featureB);
		dispatchMapClick(map, pixel, {button: 0});
		await flushInteractionDispatch();
		expect(getSelectionFeatures(store, "selected")).toEqual(["poi-b"]);

		// Normal click on empty space clears the cached selection.
		setHitFeature(null);
		dispatchMapClick(map, pixel, {button: 0});
		await flushInteractionDispatch();
		expect(getSelectionFeatures(store, "selected")).toEqual([]);
	});

	it("applies button and modifier overrides for hitTolerance, cursor, and deselectUncontrolled", async () => {
		vi.useFakeTimers();

		const {
			store,
			map,
			featureA,
			featureB,
			observedHitTolerances,
			setHitFeature,
		} = setupFeatureInteractionTest({
			mousedown: {
				selection: "mousedown",
				options: {
					main: true,
					auxiliary: {
						selectExclusively: false,
						hitTolerance: 14,
						cursor: "crosshair",
					},
					secondary: false,
					hitTolerance: 5,
					cursor: "pointer",
					deselectUncontrolled: null,
					alt: {
						hitTolerance: 22,
						cursor: "cell",
						deselectUncontrolled: ["uncontrolled"],
					},
				},
			},
		});
		const pixel = centerPixel(map);

		// Normal click uses base options.
		setHitFeature(featureA);
		dispatchMapClick(map, pixel, {button: 0});
		await flushInteractionDispatch();
		expect(observedHitTolerances.at(-1)).toBe(5);
		expect(getSelectionFeatures(store, "selected")).toEqual(["poi-a"]);
		expect(getMapCursor(store)).toBe("pointer");
		expect(getSelectionFeatures(store, "uncontrolled")).toEqual(["ext-1"]);

		// Auxiliary (middle) click applies button overrides (multi-select, hitTolerance, cursor).
		setHitFeature(featureB);
		dispatchMapClick(map, pixel, {button: 1});
		await flushInteractionDispatch();
		expect(observedHitTolerances.at(-1)).toBe(14);
		expect(getSelectionFeatures(store, "selected")).toEqual([
			"poi-a",
			"poi-b",
		]);
		expect(getMapCursor(store)).toBe("crosshair");

		// Alt+click on empty space applies modifier overrides (hitTolerance, deselectUncontrolled).
		setHitFeature(null);
		dispatchMapClick(map, pixel, {button: 0, altKey: true});
		await flushInteractionDispatch();
		expect(observedHitTolerances.at(-1)).toBe(22);
		expect(getSelectionFeatures(store, "uncontrolled")).toEqual([]);
	});

	it("cancels interaction when overrideOptionsForEvent returns false for button or modifier", async () => {
		vi.useFakeTimers();

		const {store, map, featureA, featureB, setHitFeature} =
			setupFeatureInteractionTest({
				mousedown: {
					selection: "mousedown",
					options: {
						main: true,
						secondary: false,
						ctrl: false,
						hitTolerance: 5,
					},
				},
			});
		const pixel = centerPixel(map);

		// Select featureA normally first.
		setHitFeature(featureA);
		dispatchMapClick(map, pixel, {button: 0});
		await flushInteractionDispatch();
		expect(getSelectionFeatures(store, "selected")).toEqual(["poi-a"]);

		// Right-click (secondary: false) is ignored and leaves selection untouched.
		setHitFeature(featureB);
		dispatchMapClick(map, pixel, {button: 2});
		await flushInteractionDispatch();
		expect(getSelectionFeatures(store, "selected")).toEqual(["poi-a"]);

		// Ctrl+click (ctrl: false) on empty space is ignored and leaves selection untouched.
		setHitFeature(null);
		dispatchMapClick(map, pixel, {button: 0, ctrlKey: true});
		await flushInteractionDispatch();
		expect(getSelectionFeatures(store, "selected")).toEqual(["poi-a"]);
	});

	it("does not duplicate an already-selected feature on Click A -> Shift+click B -> Shift+click A", async () => {
		vi.useFakeTimers();

		const {store, map, featureA, featureB, setHitFeature} =
			setupFeatureInteractionTest({
				mousedown: {
					selection: "mousedown",
					options: {
						main: true,
						auxiliary: false,
						secondary: false,
						hitTolerance: 5,
						shift: {
							selectExclusively: false,
						},
					},
				},
			});
		const pixel = centerPixel(map);

		setHitFeature(featureA);
		dispatchMapClick(map, pixel, {button: 0});
		await flushInteractionDispatch();
		expect(getSelectionFeatures(store, "selected")).toEqual(["poi-a"]);

		setHitFeature(featureB);
		dispatchMapClick(map, pixel, {button: 0, shiftKey: true});
		await flushInteractionDispatch();
		expect(getSelectionFeatures(store, "selected")).toEqual([
			"poi-a",
			"poi-b",
		]);

		// Shift+clicking A again must not duplicate A in Redux.
		setHitFeature(featureA);
		dispatchMapClick(map, pixel, {button: 0, shiftKey: true});
		await flushInteractionDispatch();
		expect(getSelectionFeatures(store, "selected")).toEqual([
			"poi-a",
			"poi-b",
		]);
	});

	it("updates modifier-overridden cursor over the same already-selected feature", async () => {
		vi.useFakeTimers();

		const {store, map, featureA, setHitFeature} =
			setupFeatureInteractionTest({
				mouseover: {
					selection: "mouseover",
					options: {
						main: true,
						hitTolerance: 5,
						cursor: "pointer",
						shift: {
							cursor: "copy",
						},
					},
				},
			});
		const pixel = centerPixel(map);
		const dispatchHover = (eventInit?: MouseEventInit) => {
			const [x, y] = pixel;
			const originalEvent = new MouseEvent("mousemove", {
				clientX: x,
				clientY: y,
				bubbles: true,
				...eventInit,
			}) as unknown as PointerEvent;
			const event = new MapBrowserEvent(
				"pointermove",
				map,
				originalEvent,
				false,
			);
			event.pixel = pixel;
			map.dispatchEvent(event);
		};

		// Hover featureA without modifier -> selects highlight & sets base cursor.
		setHitFeature(featureA);
		dispatchHover({button: 0});
		await flushInteractionDispatch();
		expect(getSelectionFeatures(store, "highlight")).toEqual(["poi-a"]);
		expect(getMapCursor(store)).toBe("pointer");

		// Hover the SAME already-selected feature with Shift -> cursor updates to "copy".
		dispatchHover({button: 0, shiftKey: true});
		await flushInteractionDispatch();
		expect(getSelectionFeatures(store, "highlight")).toEqual(["poi-a"]);
		expect(getMapCursor(store)).toBe("copy");

		// Release Shift over the SAME feature -> cursor reverts to "pointer".
		dispatchHover({button: 0, shiftKey: false});
		await flushInteractionDispatch();
		expect(getSelectionFeatures(store, "highlight")).toEqual(["poi-a"]);
		expect(getMapCursor(store)).toBe("pointer");

		// Move off the feature -> cursor resets to null and highlight clears.
		setHitFeature(null);
		dispatchHover({button: 0});
		await flushInteractionDispatch();
		expect(getSelectionFeatures(store, "highlight")).toEqual([]);
		expect(getMapCursor(store)).toBeNull();
	});

	it("deselects unrelated deselectUncontrolled selections during an exclusive click that adds a feature", async () => {
		vi.useFakeTimers();

		const {store, map, featureA, setHitFeature} =
			setupFeatureInteractionTest({
				mousedown: {
					selection: "mousedown",
					options: {
						main: true,
						hitTolerance: 5,
						deselectUncontrolled: ["uncontrolled"],
					},
				},
			});
		const pixel = centerPixel(map);

		expect(getSelectionFeatures(store, "uncontrolled")).toEqual(["ext-1"]);

		// Exclusive click selects featureA in "selected" AND must still clear unrelated "uncontrolled".
		setHitFeature(featureA);
		dispatchMapClick(map, pixel, {button: 0});
		await flushInteractionDispatch();

		expect(getSelectionFeatures(store, "selected")).toEqual(["poi-a"]);
		expect(getSelectionFeatures(store, "uncontrolled")).toEqual([]);
	});

	it("falls back to base options when event.originalEvent is absent", async () => {
		vi.useFakeTimers();

		const {store, map, featureA, observedHitTolerances, setHitFeature} =
			setupFeatureInteractionTest({
				mousedown: {
					selection: "mousedown",
					options: {
						main: true,
						hitTolerance: 9,
						cursor: "grab",
					},
				},
			});
		const pixel = centerPixel(map);

		setHitFeature(featureA);
		dispatchMapClick(map, pixel, undefined, true);
		await flushInteractionDispatch();

		expect(observedHitTolerances.at(-1)).toBe(9);
		expect(getSelectionFeatures(store, "selected")).toEqual(["poi-a"]);
		expect(getMapCursor(store)).toBe("grab");
	});
});
