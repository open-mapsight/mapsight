import assert from "node:assert/strict";
import {describe, it} from "node:test";

import {
	getQueryStringParameter,
	getSafeOpenerDocument,
	isBoundOpenerDocumentActive,
	isOpenerClosed,
	readRemoteData,
	readRemoteDataGeoJson,
	writeRemoteData,
} from "./adapter-utils.ts";

type FakeElement = {
	value?: string;
	attributes: Record<string, string>;
	getAttribute(name: string): string | null;
	setAttribute(name: string, value: string): void;
};

function createFakeDocument(
	elements: Record<string, FakeElement | null>,
): Document {
	return {
		querySelector(selector: string) {
			return (elements[selector] ?? null) as unknown as Element | null;
		},
	} as unknown as Document;
}

function createFakeElement(
	initialValue?: string,
	initialAttributes: Record<string, string> = {},
): FakeElement {
	const attributes = {...initialAttributes};
	const el: FakeElement = {
		attributes,
		getAttribute(name: string) {
			return Object.prototype.hasOwnProperty.call(attributes, name)
				? attributes[name]!
				: null;
		},
		setAttribute(name: string, value: string) {
			attributes[name] = value;
		},
	};
	if (initialValue !== undefined) {
		el.value = initialValue;
	}
	return el;
}

describe("adapter-utils", () => {
	describe("getQueryStringParameter", () => {
		it("extracts query parameters case-insensitively", () => {
			assert.equal(
				getQueryStringParameter(
					"https://example.test/vector-editor.html?type=detour&foo=bar",
					"type",
				),
				"detour",
			);
			assert.equal(
				getQueryStringParameter(
					"https://example.test/vector-editor.html?TYPE=main",
					"type",
				),
				"main",
			);
			assert.equal(
				getQueryStringParameter(
					"https://example.test/vector-editor.html?foo=bar",
					"type",
				),
				null,
			);
		});
	});

	describe("getSafeOpenerDocument & isOpenerClosed", () => {
		it("returns undefined when window or opener is absent", () => {
			assert.equal(getSafeOpenerDocument(undefined), undefined);
			assert.equal(getSafeOpenerDocument(null), undefined);
			assert.equal(getSafeOpenerDocument({opener: null}), undefined);
		});

		it("returns the opener document for a same-origin open window", () => {
			const doc = createFakeDocument({});
			assert.equal(
				getSafeOpenerDocument({
					opener: {closed: false, document: doc},
				}),
				doc,
			);
			assert.equal(isOpenerClosed({opener: {closed: false}}), false);
		});

		it("returns undefined when the opener window is closed", () => {
			const doc = createFakeDocument({});
			assert.equal(
				getSafeOpenerDocument({
					opener: {closed: true, document: doc},
				}),
				undefined,
			);
			assert.equal(isOpenerClosed({opener: {closed: true}}), true);
		});

		it("returns undefined without throwing on cross-origin SecurityError", () => {
			const crossOriginOpener = {
				closed: false,
				get document(): Document {
					throw new DOMException(
						"Blocked a frame with origin from accessing a cross-origin frame.",
						"SecurityError",
					);
				},
			};

			assert.doesNotThrow(() => {
				const doc = getSafeOpenerDocument({opener: crossOriginOpener});
				assert.equal(doc, undefined);
			});
		});
	});

	describe("isBoundOpenerDocumentActive", () => {
		it("returns true only when opener document identity matches and element is connected", () => {
			const docA = createFakeDocument({});
			const docB = createFakeDocument({});
			const connectedEl = {isConnected: true} as unknown as Element;
			const disconnectedEl = {isConnected: false} as unknown as Element;
			const opener = {closed: false, document: docA};

			assert.equal(
				isBoundOpenerDocumentActive(docA, connectedEl, {opener}),
				true,
			);
			assert.equal(
				isBoundOpenerDocumentActive(docA, disconnectedEl, {opener}),
				false,
			);

			// Opener navigated to another document
			opener.document = docB;
			assert.equal(
				isBoundOpenerDocumentActive(docA, connectedEl, {opener}),
				false,
			);
		});

		it("returns false when defaultView does not match window.opener or opener throws SecurityError", () => {
			const otherWindow = {} as Window;
			const docWithMismatchedView = {
				defaultView: otherWindow,
				querySelector: () => null,
			} as unknown as Document;
			const opener = {
				closed: false,
				document: docWithMismatchedView,
			};

			assert.equal(
				isBoundOpenerDocumentActive(docWithMismatchedView, null, {
					opener,
				}),
				false,
			);

			const crossOriginOpener = {
				closed: false,
				get document(): Document {
					throw new DOMException("SecurityError", "SecurityError");
				},
			};
			assert.equal(
				isBoundOpenerDocumentActive(docWithMismatchedView, null, {
					opener: crossOriginOpener,
				}),
				false,
			);
		});
	});

	describe("readRemoteData & writeRemoteData", () => {
		it("reads and writes input values and element attributes", () => {
			const input = createFakeElement("initial");
			const option = createFakeElement(undefined, {
				"data-type": "closure",
			});
			const doc = createFakeDocument({
				"#input": input,
				"#option": option,
			});

			assert.equal(readRemoteData(doc, "#input"), "initial");
			assert.equal(
				readRemoteData(doc, "#option", "data-type"),
				"closure",
			);

			writeRemoteData(doc, "#input", "updated");
			assert.equal(input.value, "updated");

			writeRemoteData(doc, "#option", "event", "data-type");
			assert.equal(option.getAttribute("data-type"), "event");
		});

		it("swallows cross-origin SecurityError thrown by querySelector", () => {
			const throwingDoc = {
				querySelector(): never {
					throw new DOMException("SecurityError", "SecurityError");
				},
			} as unknown as Document;

			assert.equal(readRemoteData(throwingDoc, "#any"), undefined);
			assert.doesNotThrow(() => {
				writeRemoteData(throwingDoc, "#any", "data");
			});
		});
	});

	describe("readRemoteDataGeoJson", () => {
		it("normalizes raw Geometry into RFC 7946 Feature with object properties (not [])", () => {
			const doc = createFakeDocument({
				"#geo": createFakeElement(
					JSON.stringify({
						type: "Point",
						coordinates: [10.5, 52.3],
					}),
				),
			});

			const result = readRemoteDataGeoJson(doc, "#geo");
			assert.ok(result);
			assert.equal(result.features?.length, 1);

			const feature = result.features?.[0];
			assert.ok(feature);
			assert.equal(feature.type, "Feature");
			assert.equal(feature.id, "0");
			assert.deepEqual(feature.geometry, {
				type: "Point",
				coordinates: [10.5, 52.3],
			});
			assert.equal(Array.isArray(feature.properties), false);
			assert.deepEqual(feature.properties, {});
		});

		it("normalizes single Feature and unpacks GeometryCollection with object properties", () => {
			const doc = createFakeDocument({
				"#geo": createFakeElement(
					JSON.stringify({
						type: "Feature",
						properties: {},
						geometry: {
							type: "GeometryCollection",
							geometries: [
								{type: "Point", coordinates: [1, 2]},
								{
									type: "LineString",
									coordinates: [
										[1, 2],
										[3, 4],
									],
								},
							],
						},
					}),
				),
			});

			const result = readRemoteDataGeoJson(doc, "#geo");
			assert.ok(result);
			assert.equal(result.features?.length, 2);

			for (const [index, feature] of (result.features ?? []).entries()) {
				assert.equal(feature.id, String(index));
				assert.equal(Array.isArray(feature.properties), false);
				assert.deepEqual(feature.properties, {});
			}
		});

		it("returns empty features array for empty value and undefined for invalid JSON", () => {
			const emptyDoc = createFakeDocument({
				"#geo": createFakeElement(""),
			});
			assert.deepEqual(readRemoteDataGeoJson(emptyDoc, "#geo"), {
				features: [],
			});

			const invalidDoc = createFakeDocument({
				"#geo": createFakeElement("{not-valid-json"),
			});
			assert.equal(readRemoteDataGeoJson(invalidDoc, "#geo"), undefined);
		});
	});
});
