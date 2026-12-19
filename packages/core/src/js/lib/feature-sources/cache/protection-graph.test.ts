import {describe, expect, it} from "vitest";

import {buildDocumentCacheKey} from "@/lib/feature-sources/cache/build-cache-key";
import type {State} from "@/types";

import {
	type ProtectionReason,
	collectProtectedSourcesFromState,
	computeProtectedSources,
} from "./protection-graph";

describe("computeProtectedSources", () => {
	it("records all direct protection reasons", () => {
		const result = computeProtectedSources({
			selected: ["s1"],
			deepLink: ["s2"],
			visible: ["s3"],
			listed: ["s4"],
			tagFilter: ["s5"],
			moduleKeep: ["s6"],
			loading: ["s7"],
			edited: ["s8"],
			pinned: ["s9"],
		});

		const expected: Array<[string, ProtectionReason]> = [
			["s1", "selected"],
			["s2", "deep-link"],
			["s3", "visible"],
			["s4", "listed"],
			["s5", "tag-filter"],
			["s6", "module-keep"],
			["s7", "loading"],
			["s8", "edited"],
			["s9", "pinned"],
		];

		expect(result.protectedSourceIds.size).toBe(9);
		expect(result.protectedCacheKeys).toEqual(result.protectedSourceIds);
		for (const [id, reason] of expected) {
			expect(result.reasonsBySourceId.get(id)).toEqual(new Set([reason]));
			expect(result.reasonsByCacheKey.get(id)).toEqual(new Set([reason]));
		}
	});

	it("computes full transitive closure through combined members and dependencies", () => {
		const result = computeProtectedSources({
			visible: ["combinedRoot"],
			combinedMembers: {
				combinedRoot: ["combinedMid", "directLeaf"],
				combinedMid: ["deepLeaf"],
			},
			dependencies: new Map([
				["deepLeaf", ["depA"]],
				["depA", ["depB"]],
				["unused", ["depUnused"]],
			]),
		});

		expect([...result.protectedSourceIds].sort()).toEqual([
			"combinedMid",
			"combinedRoot",
			"deepLeaf",
			"depA",
			"depB",
			"directLeaf",
		]);
		expect(result.protectedSourceIds.has("unused")).toBe(false);
		expect(result.protectedSourceIds.has("depUnused")).toBe(false);

		expect(result.reasonsBySourceId.get("combinedRoot")).toEqual(
			new Set(["visible"]),
		);
		expect(result.reasonsBySourceId.get("combinedMid")).toEqual(
			new Set(["combined-member"]),
		);
		expect(result.reasonsBySourceId.get("deepLeaf")).toEqual(
			new Set(["combined-member"]),
		);
		expect(result.reasonsBySourceId.get("depA")).toEqual(
			new Set(["dependency"]),
		);
		expect(result.reasonsBySourceId.get("depB")).toEqual(
			new Set(["dependency"]),
		);
	});

	it("handles cycles and self-loops without infinite recursion", () => {
		const result = computeProtectedSources({
			pinned: ["a"],
			combinedMembers: {
				a: ["b", "a"],
				b: ["c"],
				c: ["a"],
			},
			dependencies: {
				b: ["a", "d"],
				d: ["b"],
			},
		});

		expect([...result.protectedSourceIds].sort()).toEqual([
			"a",
			"b",
			"c",
			"d",
		]);
		expect(result.reasonsBySourceId.get("a")).toEqual(
			new Set(["pinned", "combined-member", "dependency"]),
		);
		expect(result.reasonsBySourceId.get("b")).toEqual(
			new Set(["combined-member", "dependency"]),
		);
		expect(result.reasonsBySourceId.get("c")).toEqual(
			new Set(["combined-member"]),
		);
		expect(result.reasonsBySourceId.get("d")).toEqual(
			new Set(["dependency"]),
		);
	});

	it("maps aliased sources sharing one URL onto the same protected cache key", () => {
		const sharedKey = buildDocumentCacheKey({
			url: "https://example.test/shared.geojson",
			revision: "v1",
		});
		const otherKey = buildDocumentCacheKey({
			url: "https://example.test/other.geojson",
			revision: "v1",
		});

		const result = computeProtectedSources({
			visible: ["aliasA"],
			selected: ["aliasB"],
			combinedMembers: {
				combinedAll: ["aliasA", "aliasC"],
			},
			sourceToCacheKey: {
				aliasA: sharedKey,
				aliasB: sharedKey,
				aliasC: otherKey,
			},
		});

		expect(result.protectedSourceIds).toEqual(
			new Set(["aliasA", "aliasB"]),
		);
		expect(result.protectedCacheKeys).toEqual(new Set([sharedKey]));
		expect(result.reasonsByCacheKey.get(sharedKey)).toEqual(
			new Set(["visible", "selected"]),
		);
		expect(result.protectedCacheKeys.has(otherKey)).toBe(false);
	});

	it("ignores prototype keys on plain Record inputs", () => {
		const result = computeProtectedSources({
			visible: ["toString", "constructor"],
			combinedMembers: {},
			dependencies: {},
			sourceToCacheKey: {},
		});

		expect(result.protectedSourceIds).toEqual(
			new Set(["toString", "constructor"]),
		);
		expect(result.protectedCacheKeys.size).toBe(0);
	});

	it("treats bare string inputs and relation values as single ids, not characters", () => {
		const result = computeProtectedSources({
			pinned: "poi",
			selected: "sel",
			combinedMembers: new Map([["poi", "member"]]),
			dependencies: {member: "dep"},
		});

		expect(result.protectedSourceIds).toEqual(
			new Set(["poi", "sel", "member", "dep"]),
		);
		expect(result.reasonsBySourceId.get("poi")).toEqual(
			new Set(["pinned"]),
		);
		expect(result.reasonsBySourceId.get("member")).toEqual(
			new Set(["combined-member"]),
		);
		expect(result.reasonsBySourceId.get("dep")).toEqual(
			new Set(["dependency"]),
		);
		for (const char of ["p", "o", "i", "s", "e", "l", "m"]) {
			expect(result.protectedSourceIds.has(char)).toBe(false);
		}
	});
});

describe("collectProtectedSourcesFromState", () => {
	it("extracts visible, selected, loading, edited, listed, and combined-member protections from core state", () => {
		const sharedUrl = "https://example.test/pois.geojson";
		const memberUrl = "https://example.test/member.geojson";
		const idleUrl = "https://example.test/idle.geojson";

		const state: State = {
			featureSources: {
				visiblePois: {
					type: "xhr-json",
					url: sharedUrl,
					data: null,
					lastUpdate: 100,
					lastActionType: "DATA_LOADED",
				},
				aliasPois: {
					type: "xhr-json",
					url: sharedUrl,
					data: null,
					lastUpdate: 100,
					lastActionType: "DATA_LOADED",
				},
				selectedSource: {
					type: "local",
					data: {
						type: "FeatureCollection",
						features: [
							{
								id: "feat-1",
								type: "Feature",
								properties: {},
								geometry: {type: "Point", coordinates: [0, 0]},
							},
						],
					},
					ids: ["feat-1"],
					featuresById: {
						"feat-1": {
							id: "feat-1",
							type: "Feature",
							properties: {},
							geometry: {type: "Point", coordinates: [0, 0]},
						},
					},
					lastUpdate: 100,
					lastActionType: "DATA_LOADED",
				},
				loadingSource: {
					type: "xhr-json",
					url: "https://example.test/loading.geojson",
					data: null,
					isLoading: true,
					lastUpdate: null,
					lastActionType: null,
				},
				editedSource: {
					type: "local",
					data: {type: "FeatureCollection", features: []},
					lastUpdate: 200,
					lastActionType: "UPDATE_FEATURE",
				},
				listedSource: {
					type: "local",
					data: {type: "FeatureCollection", features: []},
					lastUpdate: 200,
					lastActionType: "DATA_LOADED",
				},
				combinedVisible: {
					type: "combined",
					featureSourceNames: ["combinedChild"],
					data: null,
					lastUpdate: null,
					lastActionType: null,
				},
				combinedChild: {
					type: "xhr-json",
					url: memberUrl,
					data: null,
					lastUpdate: 100,
					lastActionType: "DATA_LOADED",
				},
				idleSource: {
					type: "xhr-json",
					url: idleUrl,
					data: null,
					lastUpdate: 100,
					lastActionType: "DATA_LOADED",
				},
			},
			map: {
				layers: {
					layerPois: {
						type: "VectorLayer",
						options: {
							visible: true,
							source: {
								type: "VectorFeatureSource",
								options: {
									featureSourceId: "visiblePois",
									featureSourcesControllerName:
										"featureSources",
								},
							},
						},
					},
					layerCombined: {
						type: "VectorLayer",
						options: {
							visible: false,
							source: {
								type: "VectorFeatureSource",
								options: {
									featureSourceId: "combinedVisible",
								},
							},
						},
					},
					layerIdle: {
						type: "VectorLayer",
						options: {
							visible: false,
							source: {
								type: "VectorFeatureSource",
								options: {
									featureSourceId: "idleSource",
								},
							},
						},
					},
					layerOtherController: {
						type: "VectorLayer",
						options: {
							visible: true,
							source: {
								type: "VectorFeatureSource",
								options: {
									featureSourceId: "idleSource",
									featureSourcesControllerName:
										"otherFeatureSources",
								},
							},
						},
					},
				},
				visibleLayers: ["layerCombined"],
				size: [800, 600],
			},
			featureSelections: {
				select: {features: ["feat-1", "feat-ignored"], max: 1},
			},
			list: {
				visible: true,
				featureSource: "listedSource",
			},
		};

		const result = collectProtectedSourcesFromState(state, {
			featureSourceRevision: "r42",
			deepLink: ["deepLinkedSource"],
			tagFilter: ["tagSource"],
			moduleKeep: ["moduleSource"],
			pinned: ["pinnedSource"],
			dependencies: {combinedChild: ["depTarget"]},
		});

		expect(result.reasonsBySourceId.get("visiblePois")).toEqual(
			new Set(["visible"]),
		);
		expect(result.reasonsBySourceId.get("combinedVisible")).toEqual(
			new Set(["visible"]),
		);
		expect(result.reasonsBySourceId.get("combinedChild")).toEqual(
			new Set(["combined-member"]),
		);
		expect(result.reasonsBySourceId.get("depTarget")).toEqual(
			new Set(["dependency"]),
		);
		expect(result.reasonsBySourceId.get("selectedSource")).toEqual(
			new Set(["selected"]),
		);
		expect(result.reasonsBySourceId.get("loadingSource")).toEqual(
			new Set(["loading"]),
		);
		expect(result.reasonsBySourceId.get("editedSource")).toEqual(
			new Set(["edited"]),
		);
		expect(result.reasonsBySourceId.get("listedSource")).toEqual(
			new Set(["listed"]),
		);
		expect(result.reasonsBySourceId.get("deepLinkedSource")).toEqual(
			new Set(["deep-link"]),
		);
		expect(result.reasonsBySourceId.get("tagSource")).toEqual(
			new Set(["tag-filter"]),
		);
		expect(result.reasonsBySourceId.get("moduleSource")).toEqual(
			new Set(["module-keep"]),
		);
		expect(result.reasonsBySourceId.get("pinnedSource")).toEqual(
			new Set(["pinned"]),
		);

		// Idle source and un-selected alias are not protected at source level
		expect(result.protectedSourceIds.has("idleSource")).toBe(false);
		expect(result.protectedSourceIds.has("aliasPois")).toBe(false);

		// Shared document cache key IS protected because visiblePois uses it
		const sharedDocKey = buildDocumentCacheKey({
			url: sharedUrl,
			revision: "r42",
		});
		const memberDocKey = buildDocumentCacheKey({
			url: memberUrl,
			revision: "r42",
		});
		const idleDocKey = buildDocumentCacheKey({
			url: idleUrl,
			revision: "r42",
		});
		expect(result.protectedCacheKeys.has(sharedDocKey)).toBe(true);
		expect(result.protectedCacheKeys.has(memberDocKey)).toBe(true);
		expect(result.protectedCacheKeys.has(idleDocKey)).toBe(false);
	});

	it("handles missing, null, or partial controller slices gracefully", () => {
		expect(() => collectProtectedSourcesFromState(null)).not.toThrow();
		expect(() => collectProtectedSourcesFromState(undefined)).not.toThrow();
		expect(() =>
			collectProtectedSourcesFromState({
				featureSources: {broken: undefined},
				map: {layers: null},
				featureSelections: {bad: null},
				list: {visible: false, featureSource: "hiddenList"},
			}),
		).not.toThrow();

		const result = collectProtectedSourcesFromState(
			{list: {visible: false, featureSource: "hiddenList"}},
			{pinned: ["onlyPinned"]},
		);
		expect(result.protectedSourceIds).toEqual(new Set(["onlyPinned"]));
	});

	it("treats bare string options as single ids", () => {
		const result = collectProtectedSourcesFromState(
			{},
			{
				pinned: "poi",
				visible: "vis",
				combinedMembers: {poi: "member"},
				dependencies: new Map([["member", "dep"]]),
			},
		);

		expect(result.protectedSourceIds).toEqual(
			new Set(["poi", "vis", "member", "dep"]),
		);
	});

	it("protects layers whose visible flag is omitted, before visibleLayers is populated", () => {
		const url = "https://example.test/implicit.geojson";
		const hiddenUrl = "https://example.test/hidden.geojson";
		const state: State = {
			featureSources: {
				implicitSource: {
					type: "xhr-json",
					url,
					data: null,
					lastUpdate: 100,
					lastActionType: "DATA_LOADED",
				},
				hiddenSource: {
					type: "xhr-json",
					url: hiddenUrl,
					data: null,
					lastUpdate: 100,
					lastActionType: "DATA_LOADED",
				},
			},
			map: {
				layers: {
					implicitLayer: {
						type: "VectorLayer",
						options: {
							source: {
								type: "VectorFeatureSource",
								options: {featureSourceId: "implicitSource"},
							},
						},
					},
					hiddenLayer: {
						type: "VectorLayer",
						options: {
							visible: false,
							source: {
								type: "VectorFeatureSource",
								options: {featureSourceId: "hiddenSource"},
							},
						},
					},
				},
			},
		};

		const result = collectProtectedSourcesFromState(state);

		expect(result.reasonsBySourceId.get("implicitSource")).toEqual(
			new Set(["visible"]),
		);
		expect(result.protectedSourceIds.has("hiddenSource")).toBe(false);
		expect(
			result.protectedCacheKeys.has(buildDocumentCacheKey({url})),
		).toBe(true);
		expect(
			result.protectedCacheKeys.has(
				buildDocumentCacheKey({url: hiddenUrl}),
			),
		).toBe(false);
	});

	it("isolates URL resolution failures to the affected source", () => {
		const goodUrl = "https://example.test/good.geojson";
		const state: State = {
			featureSources: {
				brokenInactive: {
					type: "xhr-json",
					url: "http://[invalid",
					data: null,
					lastUpdate: 100,
					lastActionType: "DATA_LOADED",
				},
				activeSource: {
					type: "xhr-json",
					url: goodUrl,
					data: null,
					isLoading: true,
					lastUpdate: null,
					lastActionType: null,
				},
			},
		};

		expect(() => buildDocumentCacheKey({url: "http://[invalid"})).toThrow();

		const result = collectProtectedSourcesFromState(state);

		expect(result.reasonsBySourceId.get("activeSource")).toEqual(
			new Set(["loading"]),
		);
		expect(
			result.protectedCacheKeys.has(
				buildDocumentCacheKey({url: goodUrl}),
			),
		).toBe(true);
		expect(result.protectedSourceIds.has("brokenInactive")).toBe(false);
	});
});
