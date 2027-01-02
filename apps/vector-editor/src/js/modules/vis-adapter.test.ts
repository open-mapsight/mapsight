import assert from "node:assert/strict";
import {
	after,
	afterEach,
	before,
	beforeEach,
	describe,
	it,
	mock,
} from "node:test";

import type {Feature} from "geojson";
import {type ViteDevServer, createServer} from "vite";

import type EditorMixin from "@mapsight/core/mixins/EditorMixin";

import type * as VisAdapterModule from "./vis-adapter.ts";

const SELECTOR_DETOUR_GEOJSON = '[name*="data["][name*="][detour_geojson]"]';
const SELECTOR_GEOJSON = '[name*="data["][name*="][geojson]"]';
const SELECTOR_TYPE =
	'[name*="data["][name*="][tmc_event_code]"] option:checked';
const SELECTOR_TYPE_OVERRIDE = '[name*="data["][name*="][type_override]"]';
const SELECTOR_TYPE_IS_TEMPORARY_OVERRIDE =
	'[name*="data["][name*="][is_temporary_restriction_override]"]';

type Listener = () => void;

type DispatchedAction = {
	type: string;
	payload?: unknown;
	data?: unknown;
	style?: unknown;
};

type FakeEditorHarness = {
	editor: EditorMixin;
	dispatchedActions: DispatchedAction[];
	setFeatures(next: Feature[]): void;
	getSubscriberCount(): number;
};

function createEditorHarness(
	initialFeatures: Feature[] = [],
): FakeEditorHarness {
	let currentFeatures = initialFeatures;
	const listeners = new Set<Listener>();
	const dispatchedActions: DispatchedAction[] = [];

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
		dispatch(action: DispatchedAction) {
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

function createFakeVisRemoteDoc({
	geojson = "",
	detourGeojson = "",
	type = "closure",
	isTemp = "0",
	typeOverride = "0",
	isTempOverride = "0",
} = {}) {
	const geoInput = {value: geojson, isConnected: true};
	const detourInput = {value: detourGeojson, isConnected: true};
	const typeAttrs: Record<string, string> = {
		"data-type": type,
		"data-is-temporary-restriction": isTemp,
	};
	const typeOption = {
		getAttribute(name: string) {
			return typeAttrs[name] ?? null;
		},
	};
	const typeOverrideSelect = {value: typeOverride};
	const tempOverrideSelect = {value: isTempOverride};

	const doc = {
		querySelector(selector: string) {
			switch (selector) {
				case SELECTOR_GEOJSON:
					return geoInput as unknown as Element;
				case SELECTOR_DETOUR_GEOJSON:
					return detourInput as unknown as Element;
				case SELECTOR_TYPE:
					return typeOption as unknown as Element;
				case SELECTOR_TYPE_OVERRIDE:
					return typeOverrideSelect as unknown as Element;
				case SELECTOR_TYPE_IS_TEMPORARY_OVERRIDE:
					return tempOverrideSelect as unknown as Element;
				default:
					return null;
			}
		},
	} as unknown as Document;

	return {
		doc,
		geoInput,
		detourInput,
		typeAttrs,
		typeOverrideSelect,
		tempOverrideSelect,
	};
}

/**
 * Wraps a fake opener document so `selector` initially matches nothing; calling
 * `appear()` makes a new matching input show up later in the same document.
 */
function withLateAppearingField(baseDoc: Document, selector: string) {
	let lateInput: {value: string; isConnected: boolean} | null = null;
	const doc = {
		querySelector(query: string) {
			if (query === selector) {
				return lateInput as unknown as Element | null;
			}
			return baseDoc.querySelector(query);
		},
	} as unknown as Document;

	return {
		doc,
		appear(value: string) {
			lateInput = {value, isConnected: true};
			return lateInput;
		},
	};
}

describe("vis-adapter", () => {
	let server: ViteDevServer;
	let visAdapter: typeof VisAdapterModule;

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

	before(async () => {
		server = await createServer({
			configFile: false,
			optimizeDeps: {noDiscovery: true},
			server: {middlewareMode: true, ws: false},
			ssr: {noExternal: ["@mapsight/core", "@mapsight/lib-redux"]},
			appType: "custom",
			logLevel: "error",
		});
		visAdapter = (await server.ssrLoadModule(
			"/src/js/modules/vis-adapter.ts",
		)) as typeof VisAdapterModule;
	});

	after(async () => {
		await server?.close();
	});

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

	it("guards cross-origin window.opener SecurityError without crashing", () => {
		setGlobalWindow({
			location: {
				href: "https://example.test/vector-editor.html?type=main",
			},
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
			assert.equal(visAdapter.getInitialData(), undefined);
			const teardown = visAdapter.setup(harness.editor);
			mock.timers.tick(5000);
			teardown();
		});
		assert.equal(harness.dispatchedActions.length, 0);
		assert.equal(harness.getSubscriberCount(), 0);
	});

	it("main mode: avoids redundant 1s dispatches, writes RFC 7946 GeoJSON, and cleans up", () => {
		const {doc, geoInput, typeOverrideSelect} = createFakeVisRemoteDoc({
			geojson: JSON.stringify({type: "Point", coordinates: [10, 50]}),
			type: "closure",
		});

		setGlobalWindow({
			location: {
				href: "https://example.test/vector-editor.html?type=main",
			},
			opener: {closed: false, document: doc},
			addEventListener() {},
			removeEventListener() {},
			focus() {},
		});

		assert.equal(visAdapter.getMapsightIconId(), "ort");
		const initial = visAdapter.getInitialData();
		assert.equal(initial?.features?.length, 1);
		assert.deepEqual(initial?.features?.[0]?.properties, {});

		const harness = createEditorHarness();
		const teardown = visAdapter.setup(harness.editor);

		assert.equal(harness.dispatchedActions.length, 1);
		assert.deepEqual(harness.dispatchedActions[0]?.payload, {
			style: "features",
			mapsightIconId: "vollsperrung",
			isTemporaryRestriction: false,
		});

		// Unchanged polls must not dispatch
		mock.timers.tick(5000);
		assert.equal(harness.dispatchedActions.length, 1);

		// Override change dispatches once
		typeOverrideSelect.value = "constructionWork";
		mock.timers.tick(1000);
		assert.equal(harness.dispatchedActions.length, 2);
		assert.deepEqual(harness.dispatchedActions[1]?.payload, {
			style: "features",
			mapsightIconId: "baustelle",
			isTemporaryRestriction: false,
		});

		// Store feature update writes FeatureCollection with valid properties object
		harness.setFeatures([
			{
				type: "Feature",
				id: "0",
				geometry: {type: "Point", coordinates: [8.5, 50.1]},
				properties: {},
			},
		]);
		const written = JSON.parse(geoInput.value) as {
			type: string;
			features: Array<{type: string; properties: unknown}>;
		};
		assert.equal(written.type, "FeatureCollection");
		assert.equal(written.features.length, 1);
		assert.equal(Array.isArray(written.features[0]?.properties), false);
		assert.deepEqual(written.features[0]?.properties, {});

		teardown();
		assert.equal(harness.getSubscriberCount(), 0);

		typeOverrideSelect.value = "trafficJam";
		mock.timers.tick(3000);
		assert.equal(harness.dispatchedActions.length, 2);
	});

	it("detour mode: dispatches context data only when remote GeoJSON changes", () => {
		const {doc, geoInput, typeAttrs} = createFakeVisRemoteDoc({
			geojson: JSON.stringify({type: "Point", coordinates: [10, 50]}),
			detourGeojson: JSON.stringify({
				type: "LineString",
				coordinates: [
					[10, 50],
					[11, 51],
				],
			}),
			type: "closure",
		});

		setGlobalWindow({
			location: {
				href: "https://example.test/vector-editor.html?type=detour",
			},
			opener: {closed: false, document: doc},
			addEventListener() {},
			removeEventListener() {},
			focus() {},
		});

		assert.equal(visAdapter.getMapsightIconId(), "umleitung");
		const initial = visAdapter.getInitialData();
		assert.equal(initial?.features?.[0]?.geometry.type, "LineString");

		const harness = createEditorHarness();
		const teardown = visAdapter.setup(harness.editor);

		// Initial sync dispatches context data once + context style once
		assert.equal(harness.dispatchedActions.length, 2);

		// Advancing 5 seconds with unchanged remote DOM must NOT dispatch again
		mock.timers.tick(5000);
		assert.equal(harness.dispatchedActions.length, 2);

		// Changing ONLY remote context GeoJSON dispatches ONLY setData (1 action)
		geoInput.value = JSON.stringify({type: "Point", coordinates: [12, 52]});
		mock.timers.tick(1000);
		assert.equal(harness.dispatchedActions.length, 3);

		// Unchanged ticks stay silent
		mock.timers.tick(3000);
		assert.equal(harness.dispatchedActions.length, 3);

		// Changing ONLY remote style dispatches ONLY setLayerStyle (1 action)
		typeAttrs["data-type"] = "trafficJam";
		mock.timers.tick(1000);
		assert.equal(harness.dispatchedActions.length, 4);

		teardown();
		geoInput.value = JSON.stringify({type: "Point", coordinates: [13, 53]});
		mock.timers.tick(3000);
		assert.equal(harness.dispatchedActions.length, 4);
	});

	it("main mode: does not overwrite new record's GeoJSON after opener navigates to a new document", () => {
		const recordA = createFakeVisRemoteDoc({
			geojson: JSON.stringify({type: "Point", coordinates: [1, 1]}),
			type: "closure",
		});
		const recordBInitialGeoJson = JSON.stringify({
			type: "Point",
			coordinates: [2, 2],
		});
		const recordB = createFakeVisRemoteDoc({
			geojson: recordBInitialGeoJson,
			type: "trafficJam",
		});
		const opener = {closed: false, document: recordA.doc};

		setGlobalWindow({
			location: {
				href: "https://example.test/vector-editor.html?type=main",
			},
			opener,
			addEventListener() {},
			removeEventListener() {},
			focus() {},
		});

		const harness = createEditorHarness();
		visAdapter.setup(harness.editor);
		assert.equal(harness.dispatchedActions.length, 1);
		assert.equal(harness.getSubscriberCount(), 1);

		// Opener navigates to Record B
		opener.document = recordB.doc;

		// Editing Record A's still-open popup must NOT overwrite Record B and must tear down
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

		mock.timers.tick(3000);
		assert.equal(harness.dispatchedActions.length, 1);
	});

	it("detour mode: does not overwrite new record's detour GeoJSON after opener navigates to a new document", () => {
		const recordA = createFakeVisRemoteDoc({
			geojson: JSON.stringify({type: "Point", coordinates: [1, 1]}),
			detourGeojson: JSON.stringify({
				type: "LineString",
				coordinates: [
					[1, 1],
					[2, 2],
				],
			}),
			type: "closure",
		});
		const recordBInitialDetour = JSON.stringify({
			type: "LineString",
			coordinates: [
				[5, 5],
				[6, 6],
			],
		});
		const recordB = createFakeVisRemoteDoc({
			geojson: JSON.stringify({type: "Point", coordinates: [5, 5]}),
			detourGeojson: recordBInitialDetour,
			type: "trafficJam",
		});
		const opener = {closed: false, document: recordA.doc};

		setGlobalWindow({
			location: {
				href: "https://example.test/vector-editor.html?type=detour",
			},
			opener,
			addEventListener() {},
			removeEventListener() {},
			focus() {},
		});

		const harness = createEditorHarness();
		visAdapter.setup(harness.editor);
		assert.equal(harness.dispatchedActions.length, 2);
		assert.equal(harness.getSubscriberCount(), 1);

		// Opener navigates to Record B
		opener.document = recordB.doc;

		// Editing Record A's detour popup must NOT touch Record B's detour field and must tear down
		harness.setFeatures([
			{
				type: "Feature",
				id: "0",
				geometry: {
					type: "LineString",
					coordinates: [
						[90, 90],
						[91, 91],
					],
				},
				properties: {},
			},
		]);

		assert.equal(recordB.detourInput.value, recordBInitialDetour);
		assert.equal(harness.getSubscriberCount(), 0);

		// Polling must not read Record B's context or style
		mock.timers.tick(3000);
		assert.equal(harness.dispatchedActions.length, 2);
	});

	it("main mode: never writes to a GeoJSON field that appears after setup when none was bound initially", () => {
		const base = createFakeVisRemoteDoc({type: "closure"});
		const {doc, appear} = withLateAppearingField(
			base.doc,
			SELECTOR_GEOJSON,
		);

		setGlobalWindow({
			location: {
				href: "https://example.test/vector-editor.html?type=main",
			},
			opener: {closed: false, document: doc},
			addEventListener() {},
			removeEventListener() {},
			focus() {},
		});

		const harness = createEditorHarness();
		const teardown = visAdapter.setup(harness.editor);
		assert.equal(harness.dispatchedActions.length, 1);
		// No bound GeoJSON element -> write-back is disabled entirely
		assert.equal(harness.getSubscriberCount(), 0);

		// Another record's matching field later appears in the same opener document
		const otherRecordGeoJson = JSON.stringify({
			type: "Point",
			coordinates: [3, 3],
		});
		const lateInput = appear(otherRecordGeoJson);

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

		assert.equal(lateInput.value, otherRecordGeoJson);

		// Style polling keeps working against the still-active bound document
		base.typeOverrideSelect.value = "constructionWork";
		mock.timers.tick(1000);
		assert.equal(harness.dispatchedActions.length, 2);

		teardown();
		base.typeOverrideSelect.value = "trafficJam";
		mock.timers.tick(3000);
		assert.equal(harness.dispatchedActions.length, 2);
	});

	it("detour mode: never writes to a detour GeoJSON field that appears after setup when none was bound initially", () => {
		const base = createFakeVisRemoteDoc({
			geojson: JSON.stringify({type: "Point", coordinates: [10, 50]}),
			type: "closure",
		});
		const {doc, appear} = withLateAppearingField(
			base.doc,
			SELECTOR_DETOUR_GEOJSON,
		);

		setGlobalWindow({
			location: {
				href: "https://example.test/vector-editor.html?type=detour",
			},
			opener: {closed: false, document: doc},
			addEventListener() {},
			removeEventListener() {},
			focus() {},
		});

		const harness = createEditorHarness();
		const teardown = visAdapter.setup(harness.editor);
		// Initial sync: context data + context style
		assert.equal(harness.dispatchedActions.length, 2);
		// No bound detour GeoJSON element -> write-back is disabled entirely
		assert.equal(harness.getSubscriberCount(), 0);

		// Another record's matching detour field later appears in the same opener document
		const otherRecordDetour = JSON.stringify({
			type: "LineString",
			coordinates: [
				[5, 5],
				[6, 6],
			],
		});
		const lateInput = appear(otherRecordDetour);

		harness.setFeatures([
			{
				type: "Feature",
				id: "0",
				geometry: {
					type: "LineString",
					coordinates: [
						[90, 90],
						[91, 91],
					],
				},
				properties: {},
			},
		]);
		mock.timers.tick(1000);
		harness.setFeatures([
			{
				type: "Feature",
				id: "1",
				geometry: {
					type: "LineString",
					coordinates: [
						[92, 92],
						[93, 93],
					],
				},
				properties: {},
			},
		]);

		assert.equal(lateInput.value, otherRecordDetour);
		// The context (main) GeoJSON field is never written either
		assert.equal(
			base.geoInput.value,
			JSON.stringify({type: "Point", coordinates: [10, 50]}),
		);

		// Context polling keeps working against the still-active bound document
		base.geoInput.value = JSON.stringify({
			type: "Point",
			coordinates: [12, 52],
		});
		mock.timers.tick(1000);
		assert.equal(harness.dispatchedActions.length, 3);

		teardown();
		base.geoInput.value = JSON.stringify({
			type: "Point",
			coordinates: [13, 53],
		});
		mock.timers.tick(3000);
		assert.equal(harness.dispatchedActions.length, 3);
	});

	it("pauses polling on persisted pagehide (bfcache), resumes on pageshow, and tears down on non-persisted pagehide", () => {
		const {doc, typeOverrideSelect} = createFakeVisRemoteDoc({
			geojson: JSON.stringify({type: "Point", coordinates: [10, 50]}),
			type: "closure",
		});
		const opener = {closed: false, document: doc};
		const listeners: Record<string, Set<(event?: Event) => void>> = {
			pagehide: new Set(),
			pageshow: new Set(),
		};

		setGlobalWindow({
			location: {
				href: "https://example.test/vector-editor.html?type=main",
			},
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
		visAdapter.setup(harness.editor);
		assert.equal(harness.dispatchedActions.length, 1);

		for (const listener of [...listeners.pagehide!]) {
			listener({persisted: true} as unknown as Event);
		}
		assert.equal(harness.getSubscriberCount(), 1);

		typeOverrideSelect.value = "constructionWork";
		mock.timers.tick(3000);
		assert.equal(harness.dispatchedActions.length, 1);

		for (const listener of [...listeners.pageshow!]) {
			listener({persisted: true} as unknown as Event);
		}
		assert.equal(harness.dispatchedActions.length, 2);

		for (const listener of [...listeners.pagehide!]) {
			listener({persisted: false} as unknown as Event);
		}
		assert.equal(harness.getSubscriberCount(), 0);
		assert.equal(listeners.pagehide?.size, 0);
		assert.equal(listeners.pageshow?.size, 0);

		typeOverrideSelect.value = "trafficJam";
		mock.timers.tick(2000);
		assert.equal(harness.dispatchedActions.length, 2);
	});
});
