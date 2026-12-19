import assert from "node:assert/strict";
import {afterEach, beforeEach, describe, it, mock} from "node:test";

import type {Feature} from "geojson";

import type EditorMixin from "@mapsight/core/mixins/EditorMixin";

import {getInitialData, getMapsightIconId, setup} from "./pois-adapter.ts";

const SELECTOR_GEOJSON = '[name*="data["][name*="][geojson]"]';
const SELECTOR_TYPE = '[name*="data["][name*="][type]"] option:checked';

type Listener = () => void;

type FakeEditorHarness = {
	editor: EditorMixin;
	dispatchedActions: Array<{type: string; payload?: unknown}>;
	setFeatures(next: Feature[]): void;
	getSubscriberCount(): number;
};

function createEditorHarness(
	initialFeatures: Feature[] = [],
): FakeEditorHarness {
	let currentFeatures = initialFeatures;
	const listeners = new Set<Listener>();
	const dispatchedActions: Array<{type: string; payload?: unknown}> = [];

	const store = {
		getState() {
			return {features: currentFeatures};
		},
		subscribe(listener: Listener) {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		},
		dispatch(action: {type: string; payload?: unknown}) {
			dispatchedActions.push(action);
			return action;
		},
	};

	const editor = {
		store,
		selectors: {
			features: (state: {features: Feature[]}) => state.features,
		},
		actions: {
			setDisplayStyle: (params: unknown) => ({
				type: "SET_DISPLAY_STYLE",
				payload: params,
			}),
		},
	} as unknown as EditorMixin;

	return {
		editor,
		dispatchedActions,
		setFeatures(next: Feature[]) {
			currentFeatures = next;
			for (const listener of [...listeners]) {
				listener();
			}
		},
		getSubscriberCount() {
			return listeners.size;
		},
	};
}

function createFakeRemoteDoc(initialGeoJson: string, initialType: string) {
	const geoInput = {value: initialGeoJson, isConnected: true};
	const typeOption = {value: initialType, isConnected: true};

	const doc = {
		querySelector(selector: string) {
			if (selector === SELECTOR_GEOJSON) {
				return geoInput as unknown as Element;
			}
			if (selector === SELECTOR_TYPE) {
				return typeOption as unknown as Element;
			}
			return null;
		},
	} as unknown as Document;

	return {doc, geoInput, typeOption};
}

describe("pois-adapter", () => {
	const originalWindowDescriptor = Object.getOwnPropertyDescriptor(
		globalThis,
		"window",
	);

	function setGlobalWindow(value: unknown) {
		Object.defineProperty(globalThis, "window", {
			value,
			configurable: true,
			writable: true,
		});
	}

	beforeEach(() => {
		mock.timers.enable({apis: ["setInterval"]});
	});

	afterEach(() => {
		mock.timers.reset();
		if (originalWindowDescriptor) {
			Object.defineProperty(
				globalThis,
				"window",
				originalWindowDescriptor,
			);
		} else {
			Reflect.deleteProperty(globalThis, "window");
		}
	});

	it("returns default icon id", () => {
		assert.equal(getMapsightIconId(), "ort");
	});

	it("guards cross-origin window.opener SecurityError without crashing", () => {
		setGlobalWindow({
			opener: {
				closed: false,
				get document(): Document {
					throw new DOMException(
						"Blocked cross-origin access",
						"SecurityError",
					);
				},
			},
			addEventListener() {},
			removeEventListener() {},
			focus() {},
		});

		const harness = createEditorHarness();

		assert.doesNotThrow(() => {
			assert.equal(getInitialData(), undefined);
			const teardown = setup(harness.editor);
			mock.timers.tick(5000);
			teardown();
		});
		assert.equal(harness.dispatchedActions.length, 0);
		assert.equal(harness.getSubscriberCount(), 0);
	});

	it("dispatches display style only on change and cleans up cleanly on teardown", () => {
		const {doc, geoInput, typeOption} = createFakeRemoteDoc(
			JSON.stringify({type: "Point", coordinates: [9.9, 53.5]}),
			"default",
		);
		const opener = {closed: false, document: doc};
		const pagehideListeners = new Set<() => void>();

		setGlobalWindow({
			opener,
			addEventListener(event: string, listener: () => void) {
				if (event === "pagehide") {
					pagehideListeners.add(listener);
				}
			},
			removeEventListener(event: string, listener: () => void) {
				if (event === "pagehide") {
					pagehideListeners.delete(listener);
				}
			},
			focus() {},
		});

		const initial = getInitialData();
		assert.equal(initial?.features?.length, 1);
		assert.equal(Array.isArray(initial?.features?.[0]?.properties), false);
		assert.deepEqual(initial?.features?.[0]?.properties, {});

		const harness = createEditorHarness();
		const teardown = setup(harness.editor);

		// Initial sync dispatches once
		assert.equal(harness.dispatchedActions.length, 1);
		assert.deepEqual(harness.dispatchedActions[0]?.payload, {
			style: "features",
			mapsightIconId: "ort",
			isTemporaryRestriction: false,
		});

		// Unchanged remote state across multiple 1-second ticks must NOT dispatch again
		mock.timers.tick(5000);
		assert.equal(harness.dispatchedActions.length, 1);

		// Remote type changes -> dispatches once with updated icon
		typeOption.value = "cam";
		mock.timers.tick(1000);
		assert.equal(harness.dispatchedActions.length, 2);
		assert.deepEqual(harness.dispatchedActions[1]?.payload, {
			style: "features",
			mapsightIconId: "webcam",
			isTemporaryRestriction: false,
		});

		// Subsequent unchanged ticks remain silent
		mock.timers.tick(3000);
		assert.equal(harness.dispatchedActions.length, 2);

		// Store feature update writes GeoJSON back to opener
		harness.setFeatures([
			{
				type: "Feature",
				id: "0",
				geometry: {type: "Point", coordinates: [11, 51]},
				properties: {},
			},
		]);
		assert.deepEqual(JSON.parse(geoInput.value), {
			type: "Point",
			coordinates: [11, 51],
		});

		// Teardown clears interval, store subscription, and pagehide listener
		teardown();
		assert.equal(harness.getSubscriberCount(), 0);
		assert.equal(pagehideListeners.size, 0);

		typeOption.value = "default";
		mock.timers.tick(3000);
		assert.equal(harness.dispatchedActions.length, 2);

		harness.setFeatures([
			{
				type: "Feature",
				id: "1",
				geometry: {type: "Point", coordinates: [12, 52]},
				properties: {},
			},
		]);
		assert.deepEqual(JSON.parse(geoInput.value), {
			type: "Point",
			coordinates: [11, 51],
		});
	});

	it("auto-tears down when opener closes during polling", () => {
		const {doc, typeOption} = createFakeRemoteDoc("", "default");
		const opener = {closed: false, document: doc};

		setGlobalWindow({
			opener,
			addEventListener() {},
			removeEventListener() {},
			focus() {},
		});

		const harness = createEditorHarness();
		setup(harness.editor);
		assert.equal(harness.dispatchedActions.length, 1);
		assert.equal(harness.getSubscriberCount(), 1);

		opener.closed = true;
		typeOption.value = "cam";
		mock.timers.tick(2000);

		assert.equal(harness.dispatchedActions.length, 1);
		assert.equal(harness.getSubscriberCount(), 0);
	});

	it("does not overwrite a new record's GeoJSON after opener navigates to a new document", () => {
		const recordA = createFakeRemoteDoc(
			JSON.stringify({type: "Point", coordinates: [1, 1]}),
			"default",
		);
		const recordBInitialGeoJson = JSON.stringify({
			type: "Point",
			coordinates: [2, 2],
		});
		const recordB = createFakeRemoteDoc(recordBInitialGeoJson, "cam");
		const opener = {closed: false, document: recordA.doc};

		setGlobalWindow({
			opener,
			addEventListener() {},
			removeEventListener() {},
			focus() {},
		});

		const harness = createEditorHarness();
		setup(harness.editor);
		assert.equal(harness.dispatchedActions.length, 1);
		assert.equal(harness.getSubscriberCount(), 1);

		// Opener navigates from Record A to Record B
		opener.document = recordB.doc;

		// Editing features in Record A's still-open popup must NOT touch Record B and must tear down
		harness.setFeatures([
			{
				type: "Feature",
				id: "0",
				geometry: {type: "Point", coordinates: [99, 99]},
				properties: {},
			},
		]);

		assert.equal(recordB.geoInput.value, recordBInitialGeoJson);
		assert.equal(harness.getSubscriberCount(), 0);

		// Subsequent ticks must not poll or dispatch against Record B
		mock.timers.tick(3000);
		assert.equal(harness.dispatchedActions.length, 1);
	});

	it("stops writing and tears down when the bound GeoJSON input is detached from the document", () => {
		const {doc, geoInput, typeOption} = createFakeRemoteDoc(
			JSON.stringify({type: "Point", coordinates: [1, 1]}),
			"default",
		);
		const opener = {closed: false, document: doc};

		setGlobalWindow({
			opener,
			addEventListener() {},
			removeEventListener() {},
			focus() {},
		});

		const harness = createEditorHarness();
		setup(harness.editor);
		assert.equal(harness.getSubscriberCount(), 1);

		// Simulate in-place form swap disconnecting the original input element
		geoInput.isConnected = false;

		harness.setFeatures([
			{
				type: "Feature",
				id: "0",
				geometry: {type: "Point", coordinates: [77, 77]},
				properties: {},
			},
		]);

		assert.equal(
			geoInput.value,
			JSON.stringify({type: "Point", coordinates: [1, 1]}),
		);
		assert.equal(harness.getSubscriberCount(), 0);

		typeOption.value = "cam";
		mock.timers.tick(2000);
		assert.equal(harness.dispatchedActions.length, 1);
	});

	it("never writes to a GeoJSON field that appears after setup when none was bound initially", () => {
		const typeOption = {value: "default", isConnected: true};
		let lateGeoInput: {value: string; isConnected: boolean} | null = null;
		const doc = {
			querySelector(selector: string) {
				if (selector === SELECTOR_GEOJSON) {
					return lateGeoInput as unknown as Element | null;
				}
				if (selector === SELECTOR_TYPE) {
					return typeOption as unknown as Element;
				}
				return null;
			},
		} as unknown as Document;
		const opener = {closed: false, document: doc};

		setGlobalWindow({
			opener,
			addEventListener() {},
			removeEventListener() {},
			focus() {},
		});

		const harness = createEditorHarness();
		const teardown = setup(harness.editor);
		assert.equal(harness.dispatchedActions.length, 1);
		// No bound GeoJSON element -> write-back is disabled entirely
		assert.equal(harness.getSubscriberCount(), 0);

		// Another record's matching field later appears in the same opener document
		const otherRecordGeoJson = JSON.stringify({
			type: "Point",
			coordinates: [3, 3],
		});
		lateGeoInput = {value: otherRecordGeoJson, isConnected: true};

		harness.setFeatures([
			{
				type: "Feature",
				id: "0",
				geometry: {type: "Point", coordinates: [42, 42]},
				properties: {},
			},
		]);
		mock.timers.tick(1000);
		harness.setFeatures([
			{
				type: "Feature",
				id: "1",
				geometry: {type: "Point", coordinates: [43, 43]},
				properties: {},
			},
		]);

		assert.equal(lateGeoInput.value, otherRecordGeoJson);

		// Style polling keeps working against the still-active bound document
		typeOption.value = "cam";
		mock.timers.tick(1000);
		assert.equal(harness.dispatchedActions.length, 2);

		teardown();
		typeOption.value = "default";
		mock.timers.tick(3000);
		assert.equal(harness.dispatchedActions.length, 2);
	});

	it("pauses polling on persisted pagehide (bfcache), resumes on pageshow, and tears down on non-persisted pagehide", () => {
		const {doc, typeOption} = createFakeRemoteDoc("", "default");
		const opener = {closed: false, document: doc};
		const listeners: Record<string, Set<(event?: Event) => void>> = {
			pagehide: new Set(),
			pageshow: new Set(),
		};

		setGlobalWindow({
			opener,
			addEventListener(event: string, listener: (event?: Event) => void) {
				listeners[event]?.add(listener);
			},
			removeEventListener(
				event: string,
				listener: (event?: Event) => void,
			) {
				listeners[event]?.delete(listener);
			},
			focus() {},
		});

		const harness = createEditorHarness();
		setup(harness.editor);
		assert.equal(harness.dispatchedActions.length, 1);
		assert.equal(harness.getSubscriberCount(), 1);

		// Entering bfcache (persisted: true) pauses polling without tearing down
		for (const listener of [...listeners.pagehide!]) {
			listener({persisted: true} as unknown as Event);
		}
		assert.equal(harness.getSubscriberCount(), 1);

		typeOption.value = "cam";
		mock.timers.tick(3000);
		assert.equal(harness.dispatchedActions.length, 1);

		// Restoring from bfcache (pageshow persisted: true) syncs immediately and resumes polling
		for (const listener of [...listeners.pageshow!]) {
			listener({persisted: true} as unknown as Event);
		}
		assert.equal(harness.dispatchedActions.length, 2);

		typeOption.value = "default";
		mock.timers.tick(1000);
		assert.equal(harness.dispatchedActions.length, 3);

		// Permanent unload (persisted: false) tears down everything
		for (const listener of [...listeners.pagehide!]) {
			listener({persisted: false} as unknown as Event);
		}
		assert.equal(harness.getSubscriberCount(), 0);
		assert.equal(listeners.pagehide?.size, 0);
		assert.equal(listeners.pageshow?.size, 0);

		typeOption.value = "cam";
		mock.timers.tick(2000);
		assert.equal(harness.dispatchedActions.length, 3);
	});
});
