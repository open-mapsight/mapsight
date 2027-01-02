import {AsyncLocalStorage} from "node:async_hooks";

import {afterEach, describe, expect, it, vi} from "vitest";

import {createFilteredFeatureSourceSelector} from "@/lib/feature-sources/selectors";
import {FilterController} from "@/lib/filter/controller";
import {
	type FilterRegistry,
	addFilterFunction,
	applyFilters,
	createFilterRegistry,
	getActiveFilterRegistry,
	getDefaultFilterRegistry,
	getFilterRegistryScopeResolver,
	runWithFilterRegistry,
	setFilterRegistryScopeResolver,
} from "@/lib/filter/selectors";
import type {Feature, State} from "@/types";

function makeFeature(id: string, tag: string): Feature {
	return {
		id,
		type: "Feature",
		geometry: {type: "Point", coordinates: [0, 0]},
		properties: {tag},
	};
}

const featureA = makeFeature("a", "alpha");
const featureB = makeFeature("b", "beta");
const allFeatures = [featureA, featureB];

const TEST_DEFAULT_KEYS = [
	"__testDefaultTag",
	"__testInheritedGlobal",
	"__testControllerScoped",
];

afterEach(() => {
	setFilterRegistryScopeResolver(null);
	const defaults = getDefaultFilterRegistry();
	for (const key of TEST_DEFAULT_KEYS) {
		defaults.delete(key);
	}
});

describe("filter registry and scoped applyFilters", () => {
	it("preserves default module-level addFilterFunction and applyFilters behavior", () => {
		addFilterFunction("__testDefaultTag", (features, filterState) =>
			features.filter((f) => f.properties.tag === filterState),
		);

		expect(
			applyFilters({__testDefaultTag: "alpha"}, allFeatures, "src"),
		).toEqual([featureA]);

		const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
		try {
			expect(
				applyFilters({__nonExistentFilter: true}, allFeatures, "src"),
			).toEqual(allFeatures);
			expect(infoSpy).toHaveBeenCalledWith(
				"No filter function defined for __nonExistentFilter. skipping filter",
			);
		} finally {
			infoSpy.mockRestore();
		}
	});

	it("supports isolated createFilterRegistry instances, explicit registry args, and cloning", () => {
		addFilterFunction("__testDefaultTag", (features) =>
			features.filter((f) => f.properties.tag === "alpha"),
		);

		const isolated = createFilterRegistry({
			onlyBeta: (features) =>
				features.filter((f) => f.properties.tag === "beta"),
		});

		expect(isolated.has("onlyBeta")).toBe(true);
		expect(isolated.has("__testDefaultTag")).toBe(false);
		expect(
			applyFilters({onlyBeta: true}, allFeatures, "src", isolated),
		).toEqual([featureB]);

		// Explicit registry takes precedence over active sync scope and default registry.
		const override = createFilterRegistry([
			[
				"onlyBeta",
				(features) =>
					features.filter((f) => f.properties.tag === "alpha"),
			],
		]);
		const result = runWithFilterRegistry(isolated, () =>
			applyFilters({onlyBeta: true}, allFeatures, "src", override),
		);
		expect(result).toEqual([featureA]);

		// Cloning creates an independent copy.
		const cloned = isolated.clone();
		cloned.add("extra", (features) => features.slice(0, 1));
		expect(isolated.has("extra")).toBe(false);
		expect(cloned.has("extra")).toBe(true);
		expect(Array.from(cloned.entries()).map(([k]) => k)).toEqual([
			"onlyBeta",
			"extra",
		]);
		expect(cloned.delete("extra")).toBe(true);
		expect(cloned.delete("extra")).toBe(false);
	});

	it("supports inheritDefaults with local overrides and deletions without mutating defaults", () => {
		addFilterFunction("__testInheritedGlobal", (features) =>
			features.filter((f) => f.properties.tag === "alpha"),
		);

		const inheriting = createFilterRegistry(undefined, {
			inheritDefaults: true,
		});
		expect(inheriting.has("__testInheritedGlobal")).toBe(true);
		expect(
			applyFilters(
				{__testInheritedGlobal: true},
				allFeatures,
				"src",
				inheriting,
			),
		).toEqual([featureA]);

		// Override locally without changing default registry.
		inheriting.add("__testInheritedGlobal", (features) =>
			features.filter((f) => f.properties.tag === "beta"),
		);
		expect(
			applyFilters(
				{__testInheritedGlobal: true},
				allFeatures,
				"src",
				inheriting,
			),
		).toEqual([featureB]);
		expect(
			applyFilters({__testInheritedGlobal: true}, allFeatures, "src"),
		).toEqual([featureA]);

		// Delete locally hides the inherited key without removing it from defaults.
		expect(inheriting.delete("__testInheritedGlobal")).toBe(true);
		expect(inheriting.has("__testInheritedGlobal")).toBe(false);
		expect(getDefaultFilterRegistry().has("__testInheritedGlobal")).toBe(
			true,
		);

		// Cloning preserves deletion when inheriting, and snapshots when isolated.
		const inheritingClone = inheriting.clone();
		expect(inheritingClone.has("__testInheritedGlobal")).toBe(false);
		const isolatedSnapshot = createFilterRegistry(undefined, {
			inheritDefaults: true,
		}).clone({inheritDefaults: false});
		expect(isolatedSnapshot.has("__testInheritedGlobal")).toBe(true);
	});

	it("supports nested runWithFilterRegistry scopes and restores on throw", () => {
		const outer = createFilterRegistry({
			tag: (features) =>
				features.filter((f) => f.properties.tag === "alpha"),
		});
		const inner = createFilterRegistry({
			tag: (features) =>
				features.filter((f) => f.properties.tag === "beta"),
		});

		expect(getActiveFilterRegistry()).toBe(getDefaultFilterRegistry());

		runWithFilterRegistry(outer, () => {
			expect(getActiveFilterRegistry()).toBe(outer);
			expect(applyFilters({tag: true}, allFeatures, "src")).toEqual([
				featureA,
			]);

			expect(() =>
				runWithFilterRegistry(inner, () => {
					expect(getActiveFilterRegistry()).toBe(inner);
					expect(
						applyFilters({tag: true}, allFeatures, "src"),
					).toEqual([featureB]);
					throw new Error("boom");
				}),
			).toThrow("boom");

			// Restored to outer after inner threw.
			expect(getActiveFilterRegistry()).toBe(outer);
			expect(applyFilters({tag: true}, allFeatures, "src")).toEqual([
				featureA,
			]);
		});

		// Restored to default after outer returned.
		expect(getActiveFilterRegistry()).toBe(getDefaultFilterRegistry());
	});

	it("writes addFilterFunction and FilterController into the active scope without mutating defaults", () => {
		const scoped = createFilterRegistry();

		runWithFilterRegistry(scoped, () => {
			addFilterFunction("scopedOnly", (features) =>
				features.filter((f) => f.properties.tag === "beta"),
			);
			new FilterController("__testControllerScoped", (features) =>
				features.filter((f) => f.properties.tag === "alpha"),
			);

			expect(
				applyFilters({scopedOnly: true}, allFeatures, "src"),
			).toEqual([featureB]);
			expect(
				applyFilters(
					{__testControllerScoped: true},
					allFeatures,
					"src",
				),
			).toEqual([featureA]);
		});

		expect(getDefaultFilterRegistry().has("scopedOnly")).toBe(false);
		expect(getDefaultFilterRegistry().has("__testControllerScoped")).toBe(
			false,
		);
		expect(scoped.has("scopedOnly")).toBe(true);
		expect(scoped.has("__testControllerScoped")).toBe(true);
	});

	it("isolates concurrent interleaved async requests via AsyncLocalStorage", async () => {
		const als = new AsyncLocalStorage<FilterRegistry>();
		const resolver = () => als.getStore();
		setFilterRegistryScopeResolver(resolver);
		expect(getFilterRegistryScopeResolver()).toBe(resolver);

		const delay = (ms: number) =>
			new Promise<void>((resolve) => setTimeout(resolve, ms));

		const runRequest = (
			expectedTag: string,
			firstDelayMs: number,
			secondDelayMs: number,
		) => {
			const registry = createFilterRegistry();
			return als.run(registry, async () => {
				// Register under the exact same filter key in both concurrent requests!
				addFilterFunction("tenantFilter", (features) =>
					features.filter((f) => f.properties.tag === expectedTag),
				);
				await delay(firstDelayMs);

				const direct = applyFilters(
					{tenantFilter: true},
					allFeatures,
					"places",
				);

				await delay(secondDelayMs);

				// Per-request selector created inside the request picks up the ALS registry.
				const selector = createFilteredFeatureSourceSelector(
					"featureSources",
					"places",
				);
				const state: State = {
					featureSources: {
						places: {
							type: "local",
							filters: ["tenantFilter"],
							data: {
								type: "FeatureCollection",
								features: allFeatures,
							},
							ids: ["a", "b"],
							lastUpdate: null,
							lastActionType: null,
						},
					},
					tenantFilter: true,
				};
				const selected = selector(state);
				return {
					directIds: direct.map((f) => f.id),
					selectedIds: selected?.ids ?? [],
				};
			});
		};

		const [resA, resB] = await Promise.all([
			runRequest("alpha", 15, 5),
			runRequest("beta", 5, 15),
		]);

		expect(resA).toEqual({directIds: ["a"], selectedIds: ["a"]});
		expect(resB).toEqual({directIds: ["b"], selectedIds: ["b"]});
		expect(getDefaultFilterRegistry().has("tenantFilter")).toBe(false);
	});

	it("invalidates shared createFilteredFeatureSourceSelector caches across registries, featuresKey reuse, and filter mutations", () => {
		const selector = createFilteredFeatureSourceSelector(
			"featureSources",
			"places",
		);
		const makeState = (
			featuresKey = "shared-key",
			extra?: string,
		): State => ({
			featureSources: {
				places: {
					type: "local",
					filters: ["tenantFilter"],
					featuresKey,
					data: {
						type: "FeatureCollection",
						features: allFeatures,
					},
					ids: ["a", "b"],
					lastUpdate: extra ? 2 : 1,
					lastActionType: null,
				},
			},
			tenantFilter: true,
		});

		const registryA = createFilterRegistry({
			tenantFilter: (features) =>
				features.filter((f) => f.properties.tag === "alpha"),
		});
		const registryB = createFilterRegistry({
			tenantFilter: (features) =>
				features.filter((f) => f.properties.tag === "beta"),
		});

		const sharedState = makeState("shared-key");

		// Same state across two registries never leaks registryA's cached result into registryB.
		const firstA = runWithFilterRegistry(registryA, () =>
			selector(sharedState),
		);
		expect(firstA?.ids).toEqual(["a"]);
		// Same state + same registry + unchanged version preserves reference stability.
		const secondA = runWithFilterRegistry(registryA, () =>
			selector(sharedState),
		);
		expect(secondA).toBe(firstA);

		const resultB = runWithFilterRegistry(registryB, () =>
			selector(sharedState),
		);
		expect(resultB?.ids).toEqual(["b"]);

		// Different source objects sharing the same featuresKey across registries must recompute.
		const otherSourceSameKey = makeState("shared-key", "other");
		const resultAFromSameKey = runWithFilterRegistry(registryA, () =>
			selector(otherSourceSameKey),
		);
		expect(resultAFromSameKey?.ids).toEqual(["a"]);

		// Mutating a filter function in the active registry invalidates the cache
		// for both identical state and another source sharing featuresKey.
		registryA.add("tenantFilter", (features) =>
			features.filter((f) => f.properties.tag === "beta"),
		);
		const afterAddSameState = runWithFilterRegistry(registryA, () =>
			selector(otherSourceSameKey),
		);
		expect(afterAddSameState?.ids).toEqual(["b"]);

		// Deleting a filter function also invalidates the cache.
		const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
		try {
			registryA.delete("tenantFilter");
			const afterDelete = runWithFilterRegistry(registryA, () =>
				selector(makeState("shared-key", "after-delete")),
			);
			expect(afterDelete?.ids).toEqual(["a", "b"]);
		} finally {
			infoSpy.mockRestore();
		}

		// Inheriting registries invalidate when the default registry changes.
		addFilterFunction("__testInheritedGlobal", (features) =>
			features.filter((f) => f.properties.tag === "alpha"),
		);
		const inheriting = createFilterRegistry(undefined, {
			inheritDefaults: true,
		});
		const inheritedSelector = createFilteredFeatureSourceSelector(
			"featureSources",
			"places",
		);
		const inheritedState: State = {
			featureSources: {
				places: {
					type: "local",
					filters: ["__testInheritedGlobal"],
					featuresKey: "inherited-key",
					data: {
						type: "FeatureCollection",
						features: allFeatures,
					},
					ids: ["a", "b"],
					lastUpdate: 1,
					lastActionType: null,
				},
			},
			__testInheritedGlobal: true,
		};
		expect(
			runWithFilterRegistry(inheriting, () =>
				inheritedSelector(inheritedState),
			)?.ids,
		).toEqual(["a"]);

		addFilterFunction("__testInheritedGlobal", (features) =>
			features.filter((f) => f.properties.tag === "beta"),
		);
		expect(
			runWithFilterRegistry(inheriting, () =>
				inheritedSelector(inheritedState),
			)?.ids,
		).toEqual(["b"]);
	});

	it("FilterController retains its constructor registry across subsequent setFilterFunction calls", () => {
		const registryA = createFilterRegistry();
		const registryB = createFilterRegistry();
		const registryC = createFilterRegistry();

		// 1. Explicitly passed constructor registry is retained even inside runWithFilterRegistry(B, ...).
		const explicitController = new FilterController(
			"tenantFilter",
			(features) => features.filter((f) => f.properties.tag === "alpha"),
			registryA,
		);
		expect(
			applyFilters({tenantFilter: true}, allFeatures, "src", registryA),
		).toEqual([featureA]);

		runWithFilterRegistry(registryB, () => {
			explicitController.setFilterFunction((features) =>
				features.filter((f) => f.properties.tag === "beta"),
			);
		});

		expect(
			applyFilters({tenantFilter: true}, allFeatures, "src", registryA),
		).toEqual([featureB]);
		expect(registryB.has("tenantFilter")).toBe(false);
		expect(getDefaultFilterRegistry().has("tenantFilter")).toBe(false);

		// Explicit override on setFilterFunction still targets the passed registry.
		explicitController.setFilterFunction(
			(features) => features.filter((f) => f.properties.tag === "alpha"),
			registryC,
		);
		expect(
			applyFilters({tenantFilter: true}, allFeatures, "src", registryC),
		).toEqual([featureA]);
		expect(
			applyFilters({tenantFilter: true}, allFeatures, "src", registryA),
		).toEqual([featureB]);

		// 2. Active registry captured at construction is also retained later.
		const scopedController = runWithFilterRegistry(
			registryA,
			() =>
				new FilterController("capturedFilter", (features) =>
					features.filter((f) => f.properties.tag === "alpha"),
				),
		);
		runWithFilterRegistry(registryB, () => {
			scopedController.setFilterFunction((features) =>
				features.filter((f) => f.properties.tag === "beta"),
			);
		});
		expect(
			applyFilters({capturedFilter: true}, allFeatures, "src", registryA),
		).toEqual([featureB]);
		expect(registryB.has("capturedFilter")).toBe(false);
	});
});
