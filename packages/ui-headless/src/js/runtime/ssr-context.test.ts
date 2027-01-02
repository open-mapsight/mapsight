import {AsyncLocalStorage} from "node:async_hooks";

import {afterEach, describe, expect, it} from "vitest";

import {
	addFilterFunction,
	applyFilters,
	createFilterRegistry,
	getDefaultFilterRegistry,
	getFilterRegistryScopeResolver,
	runWithFilterRegistry,
	setFilterRegistryScopeResolver,
} from "@mapsight/core/lib/filter/selectors";
import type {Feature} from "@mapsight/core/types";

import {getSiteConfig, setSiteConfig, siteConfig} from "../config";
import {
	FEATURE_LIST,
	FEATURE_SOURCES,
	USER_GEOLOCATION,
} from "../config/constants/controllers";
import {createHeadlessMapsightStore} from "../create-headless-app";
import {
	getDictionary,
	getDocumentLanguage,
	registerTranslations,
	setDocumentLanguage,
	translate,
} from "../helpers/i18n";
import createLangPlugin from "../plugins/common/lang";
import {createFeatureListSelector} from "../selectors/feature-list";
import {
	type RootStateSlice,
	createFeatureSourceSelector,
} from "../store/selectors";
import {
	type MapsightRuntimeScope,
	createDefaultSiteConfig,
	createMapsightRuntimeScope,
	getActiveMapsightRuntimeScope,
	getMapsightRuntimeScopeResolver,
	runWithMapsightRuntime,
	setMapsightRuntimeScopeResolver,
} from "./ssr-context";

const initialDefaults = createDefaultSiteConfig();

const features: Feature[] = [
	{
		id: "a",
		type: "Feature",
		geometry: {type: "Point", coordinates: [0, 0]},
		properties: {tenant: "A"},
	},
	{
		id: "b",
		type: "Feature",
		geometry: {type: "Point", coordinates: [1, 1]},
		properties: {tenant: "B"},
	},
];

afterEach(() => {
	setMapsightRuntimeScopeResolver(null);
	setFilterRegistryScopeResolver(null);
	setDocumentLanguage("de");
	setSiteConfig({
		baseUrl: initialDefaults.baseUrl,
		imagesUrl: initialDefaults.imagesUrl,
		searchUrl: initialDefaults.searchUrl,
		searchQueryParameter: initialDefaults.searchQueryParameter,
		topOffsetForView: initialDefaults.topOffsetForView,
	});
	delete siteConfig.lang;
	delete getDictionary()["fr-CH"];
	getDefaultFilterRegistry().delete("tenantFilter");
});

describe("MapsightRuntimeScope (SSR isolation)", () => {
	it("preserves backwards-compatible unscoped defaults for i18n and siteConfig", () => {
		expect(getActiveMapsightRuntimeScope()).toBeUndefined();
		expect(getDocumentLanguage()).toBe("de");
		expect(translate("show")).toBe("anzeigen");
		expect(siteConfig.baseUrl).toBe(initialDefaults.baseUrl);
		expect(getSiteConfig().imagesUrl).toBe("/images/");
		expect(Object.keys(siteConfig)).toEqual([
			"baseUrl",
			"imagesUrl",
			"searchUrl",
			"searchQueryParameter",
			"topOffsetForView",
		]);
		expect({...siteConfig}).toEqual(initialDefaults);

		setSiteConfig({baseUrl: "https://global.example"});
		expect(siteConfig.baseUrl).toBe("https://global.example");
	});

	it("isolates language, translations, siteConfig, and filterRegistry inside runWithMapsightRuntime", () => {
		const scope = createMapsightRuntimeScope({
			language: "en",
			translations: {
				en: {shareLink: "Scoped EN share"},
				"fr-CH": {shareLink: "Partager CH"},
			},
			siteConfig: {
				baseUrl: "https://scoped.example",
				imagesUrl: "/scoped-images/",
			},
			filterRegistry: createFilterRegistry({
				tenantFilter: (list) =>
					list.filter((f) => f.properties.tenant === "A"),
			}),
		});

		const output = runWithMapsightRuntime(scope, () => {
			expect(getActiveMapsightRuntimeScope()).toBe(scope);
			expect(getDocumentLanguage()).toBe("en");
			expect(translate("shareLink")).toBe("Scoped EN share");
			// Explicit language parameter still resolves from the active scope's dictionary.
			expect(translate("shareLink", "fr-CH")).toBe("Partager CH");
			expect(translate("shareLink", "de")).toBe("Link teilen");

			// Mutating i18n and siteConfig inside the scope only touches the scope.
			setDocumentLanguage("en-GB");
			registerTranslations({en: {marker: "Scoped pin"}});
			siteConfig.baseUrl = "https://mutated-in-scope.example";
			setSiteConfig({searchQueryParameter: "q"});

			expect(getDocumentLanguage()).toBe("en-GB");
			expect(translate("marker")).toBe("Scoped pin");
			expect(siteConfig.baseUrl).toBe("https://mutated-in-scope.example");
			expect(getSiteConfig().searchQueryParameter).toBe("q");
			expect({...siteConfig}).toMatchObject({
				baseUrl: "https://mutated-in-scope.example",
				imagesUrl: "/scoped-images/",
				searchQueryParameter: "q",
			});

			return applyFilters({tenantFilter: true}, features, "places");
		});

		expect(output.map((f) => f.id)).toEqual(["a"]);

		// Module defaults are completely untouched.
		expect(getActiveMapsightRuntimeScope()).toBeUndefined();
		expect(getDocumentLanguage()).toBe("de");
		expect(translate("shareLink", "en")).toBe("Share link");
		expect(translate("marker", "en")).toBe("Marker");
		expect(getDictionary()["fr-CH"]).toBeUndefined();
		expect(siteConfig.baseUrl).toBe(initialDefaults.baseUrl);
		expect(siteConfig.imagesUrl).toBe("/images/");
		expect(siteConfig.searchQueryParameter).toBe("query");
		expect(getDefaultFilterRegistry().has("tenantFilter")).toBe(false);
	});

	it("restores nested scopes even when an error is thrown", () => {
		const outer = createMapsightRuntimeScope({
			language: "en",
			siteConfig: {baseUrl: "https://outer.example"},
			filterRegistry: createFilterRegistry({
				tenantFilter: (list) =>
					list.filter((f) => f.properties.tenant === "A"),
			}),
		});
		const inner = createMapsightRuntimeScope({
			language: "de",
			siteConfig: {baseUrl: "https://inner.example"},
			filterRegistry: createFilterRegistry({
				tenantFilter: (list) =>
					list.filter((f) => f.properties.tenant === "B"),
			}),
		});

		runWithMapsightRuntime(outer, () => {
			expect(siteConfig.baseUrl).toBe("https://outer.example");
			expect(() =>
				runWithMapsightRuntime(inner, () => {
					expect(siteConfig.baseUrl).toBe("https://inner.example");
					expect(getDocumentLanguage()).toBe("de");
					expect(
						applyFilters({tenantFilter: true}, features, "places"),
					).toHaveLength(1);
					expect(
						applyFilters(
							{tenantFilter: true},
							features,
							"places",
						)[0]?.id,
					).toBe("b");
					throw new Error("inner failure");
				}),
			).toThrow("inner failure");

			expect(getActiveMapsightRuntimeScope()).toBe(outer);
			expect(siteConfig.baseUrl).toBe("https://outer.example");
			expect(getDocumentLanguage()).toBe("en");
			expect(
				applyFilters({tenantFilter: true}, features, "places")[0]?.id,
			).toBe("a");
		});

		expect(getActiveMapsightRuntimeScope()).toBeUndefined();
		expect(siteConfig.baseUrl).toBe(initialDefaults.baseUrl);
	});

	it("isolates concurrent interleaved async renders via AsyncLocalStorage with zero bleed", async () => {
		const als = new AsyncLocalStorage<MapsightRuntimeScope>();
		const resolver = () => als.getStore();
		setMapsightRuntimeScopeResolver(resolver);
		expect(getMapsightRuntimeScopeResolver()).toBe(resolver);

		const delay = (ms: number) =>
			new Promise<void>((resolve) => setTimeout(resolve, ms));

		const requestA = async () => {
			const scope = createMapsightRuntimeScope({
				language: "de",
				translations: {
					de: {shareLink: "Tenant A teilen"},
				},
				siteConfig: {
					baseUrl: "https://tenant-a.example",
					imagesUrl: "/tenant-a-img/",
				},
				filterRegistry: createFilterRegistry(),
			});

			return als.run(scope, async () => {
				// Register filter function inside the ALS request — must stay isolated.
				addFilterFunction("tenantFilter", (list) =>
					list.filter((f) => f.properties.tenant === "A"),
				);
				await delay(15);

				// Mutate translations & siteConfig mid-request via legacy mutable APIs.
				registerTranslations({de: {marker: "Marker A"}});
				siteConfig.baseUrl = "https://tenant-a-updated.example";

				await delay(10);

				return {
					lang: getDocumentLanguage(),
					shareLink: translate("shareLink"),
					marker: translate("marker"),
					baseUrlDirect: siteConfig.baseUrl,
					baseUrlGetter: getSiteConfig().baseUrl,
					imagesUrl: siteConfig.imagesUrl,
					filteredIds: applyFilters(
						{tenantFilter: true},
						features,
						"places",
					).map((f) => f.id),
				};
			});
		};

		const requestB = async () => {
			const scope = createMapsightRuntimeScope({
				language: "en",
				translations: {
					en: {shareLink: "Tenant B share"},
				},
				siteConfig: {
					baseUrl: "https://tenant-b.example",
					imagesUrl: "/tenant-b-img/",
				},
				filterRegistry: createFilterRegistry(),
			});

			return als.run(scope, async () => {
				addFilterFunction("tenantFilter", (list) =>
					list.filter((f) => f.properties.tenant === "B"),
				);
				await delay(5);

				registerTranslations({en: {marker: "Marker B"}});
				setSiteConfig({baseUrl: "https://tenant-b-updated.example"});

				await delay(20);

				return {
					lang: getDocumentLanguage(),
					shareLink: translate("shareLink"),
					marker: translate("marker"),
					baseUrlDirect: siteConfig.baseUrl,
					baseUrlGetter: getSiteConfig().baseUrl,
					imagesUrl: siteConfig.imagesUrl,
					filteredIds: applyFilters(
						{tenantFilter: true},
						features,
						"places",
					).map((f) => f.id),
				};
			});
		};

		const [resA, resB] = await Promise.all([requestA(), requestB()]);

		expect(resA).toEqual({
			lang: "de",
			shareLink: "Tenant A teilen",
			marker: "Marker A",
			baseUrlDirect: "https://tenant-a-updated.example",
			baseUrlGetter: "https://tenant-a-updated.example",
			imagesUrl: "/tenant-a-img/",
			filteredIds: ["a"],
		});
		expect(resB).toEqual({
			lang: "en",
			shareLink: "Tenant B share",
			marker: "Marker B",
			baseUrlDirect: "https://tenant-b-updated.example",
			baseUrlGetter: "https://tenant-b-updated.example",
			imagesUrl: "/tenant-b-img/",
			filteredIds: ["b"],
		});

		// Global defaults remain completely untouched.
		expect(getDocumentLanguage()).toBe("de");
		expect(translate("shareLink", "de")).toBe("Link teilen");
		expect(translate("shareLink", "en")).toBe("Share link");
		expect(translate("marker", "de")).toBe("Markierung");
		expect(translate("marker", "en")).toBe("Marker");
		expect(siteConfig.baseUrl).toBe(initialDefaults.baseUrl);
		expect(siteConfig.imagesUrl).toBe("/images/");
		expect(getDefaultFilterRegistry().has("tenantFilter")).toBe(false);
	});

	it("isolates createHeadlessMapsightStore when runtimeScope is provided", () => {
		const scope = createMapsightRuntimeScope();

		createHeadlessMapsightStore(
			{},
			{
				baseUrl: "https://headless-tenant.example",
				imagesUrl: "/headless-images/",
				lang: "en",
				plugins: [["lang", createLangPlugin()]],
				runtimeScope: scope,
			},
		);

		expect(scope.language).toBe("en");
		expect(scope.siteConfig.baseUrl).toBe(
			"https://headless-tenant.example",
		);
		expect(scope.siteConfig.imagesUrl).toBe("/headless-images/");

		// Module defaults are unchanged.
		expect(getDocumentLanguage()).toBe("de");
		expect(siteConfig.baseUrl).toBe(initialDefaults.baseUrl);
		expect(siteConfig.imagesUrl).toBe("/images/");
	});

	it("clears the core filter bridge without clobbering an independent core resolver", () => {
		setMapsightRuntimeScopeResolver(() => undefined);
		expect(getFilterRegistryScopeResolver()).not.toBeNull();

		const independentCoreResolver = () => createFilterRegistry();
		setFilterRegistryScopeResolver(independentCoreResolver);

		// Clearing headless resolver must leave the independently installed core resolver intact.
		setMapsightRuntimeScopeResolver(null);
		expect(getFilterRegistryScopeResolver()).toBe(independentCoreResolver);
	});

	it("restores a previously installed core filter resolver when clearing the headless resolver", () => {
		const priorRegistry = createFilterRegistry({
			tenantFilter: (list) =>
				list.filter((f) => f.properties.tenant === "A"),
		});
		const priorCoreResolver = () => priorRegistry;
		setFilterRegistryScopeResolver(priorCoreResolver);

		const als = new AsyncLocalStorage<MapsightRuntimeScope>();
		setMapsightRuntimeScopeResolver(() => als.getStore());
		expect(getFilterRegistryScopeResolver()).not.toBe(priorCoreResolver);

		// Replacing the headless resolver keeps the original priorCoreResolver as restore target.
		setMapsightRuntimeScopeResolver(() => als.getStore());

		// Outside any ALS store, the bridge falls back to the previously installed core resolver.
		expect(
			applyFilters({tenantFilter: true}, features, "places").map(
				(f) => f.id,
			),
		).toEqual(["a"]);

		// Clearing the headless resolver restores priorCoreResolver directly.
		setMapsightRuntimeScopeResolver(null);
		expect(getFilterRegistryScopeResolver()).toBe(priorCoreResolver);
	});

	it("isolates Object.defineProperty and preserves Proxy invariants on siteConfig", () => {
		const scope = createMapsightRuntimeScope({
			siteConfig: {baseUrl: "https://initial-scope.example"},
		});

		runWithMapsightRuntime(scope, () => {
			Object.defineProperty(siteConfig, "baseUrl", {
				value: "https://defined-explicit.example",
				writable: true,
				enumerable: true,
				configurable: true,
			});
			expect(siteConfig.baseUrl).toBe("https://defined-explicit.example");
			expect(scope.siteConfig.baseUrl).toBe(
				"https://defined-explicit.example",
			);

			// Descriptor omitting configurable also targets only the active scope.
			Object.defineProperty(siteConfig, "baseUrl", {
				value: "https://defined-short.example",
			});
			expect(siteConfig.baseUrl).toBe("https://defined-short.example");
			expect(scope.siteConfig.baseUrl).toBe(
				"https://defined-short.example",
			);
			expect(
				Object.getOwnPropertyDescriptor(siteConfig, "baseUrl"),
			).toMatchObject({
				value: "https://defined-short.example",
				configurable: true,
			});

			// Non-configurable definitions are rejected cleanly without mutating scope or defaults.
			expect(
				Reflect.defineProperty(siteConfig, "baseUrl", {
					value: "https://rejected.example",
					configurable: false,
				}),
			).toBe(false);
			expect(siteConfig.baseUrl).toBe("https://defined-short.example");

			// `has`, `ownKeys`, and `deleteProperty` stay consistent with the active scope.
			siteConfig.lang = "en";
			expect("lang" in siteConfig).toBe(true);
			expect(Object.keys(siteConfig)).toContain("lang");
			delete siteConfig.lang;
			expect("lang" in siteConfig).toBe(false);
		});

		// Global defaults remain completely untouched.
		expect(siteConfig.baseUrl).toBe(initialDefaults.baseUrl);
		expect(
			Object.getOwnPropertyDescriptor(siteConfig, "baseUrl"),
		).toMatchObject({
			value: initialDefaults.baseUrl,
			writable: true,
			enumerable: true,
			configurable: true,
		});
	});

	it("rejects preventExtensions on siteConfig without breaking Proxy invariants across scopes", () => {
		expect(Reflect.preventExtensions(siteConfig)).toBe(false);
		expect(Object.isExtensible(siteConfig)).toBe(true);
		expect(() => Object.preventExtensions(siteConfig)).toThrow(TypeError);
		expect(Object.isExtensible(siteConfig)).toBe(true);

		// Subsequent reflective operations continue working cleanly outside and inside scopes.
		expect(Object.keys(siteConfig)).toContain("baseUrl");
		expect(
			Object.getOwnPropertyDescriptor(siteConfig, "baseUrl"),
		).toMatchObject({
			value: initialDefaults.baseUrl,
			configurable: true,
		});

		const scopeA = createMapsightRuntimeScope({
			siteConfig: {baseUrl: "https://extensible-a.example"},
		});
		const scopeB = createMapsightRuntimeScope({
			siteConfig: {baseUrl: "https://extensible-b.example"},
		});

		runWithMapsightRuntime(scopeA, () => {
			expect(Reflect.preventExtensions(siteConfig)).toBe(false);
			expect(Object.isExtensible(siteConfig)).toBe(true);
			expect(Object.keys(siteConfig)).toContain("baseUrl");
			expect(
				Object.getOwnPropertyDescriptor(siteConfig, "baseUrl"),
			).toMatchObject({
				value: "https://extensible-a.example",
				configurable: true,
			});
			Object.defineProperty(siteConfig, "baseUrl", {
				value: "https://extensible-a-updated.example",
				writable: true,
				enumerable: true,
				configurable: true,
			});
			expect(siteConfig.baseUrl).toBe(
				"https://extensible-a-updated.example",
			);
			expect(scopeA.siteConfig.baseUrl).toBe(
				"https://extensible-a-updated.example",
			);
		});

		runWithMapsightRuntime(scopeB, () => {
			expect(Object.keys(siteConfig)).toContain("baseUrl");
			expect(
				Object.getOwnPropertyDescriptor(siteConfig, "baseUrl"),
			).toMatchObject({
				value: "https://extensible-b.example",
				configurable: true,
			});
		});

		expect(siteConfig.baseUrl).toBe(initialDefaults.baseUrl);
	});

	it("gives createMapsightRuntimeScope() an isolated inheritDefaults filterRegistry by default", () => {
		addFilterFunction("tenantFilter", (list) =>
			list.filter((f) => f.properties.tenant === "A"),
		);

		const scopeA = createMapsightRuntimeScope();
		const scopeB = createMapsightRuntimeScope();

		expect(scopeA.filterRegistry).toBeDefined();
		expect(scopeB.filterRegistry).toBeDefined();
		expect(scopeA.filterRegistry).not.toBe(scopeB.filterRegistry);
		expect(scopeA.filterRegistry).not.toBe(getDefaultFilterRegistry());

		// Both scopes inherit globally registered startup filters.
		expect(
			runWithMapsightRuntime(scopeA, () =>
				applyFilters({tenantFilter: true}, features, "places").map(
					(f) => f.id,
				),
			),
		).toEqual(["a"]);

		// Mutating filters inside scopeA never affects scopeB or global defaults.
		runWithMapsightRuntime(scopeA, () => {
			addFilterFunction("tenantFilter", (list) =>
				list.filter((f) => f.properties.tenant === "B"),
			);
		});
		expect(
			runWithMapsightRuntime(scopeA, () =>
				applyFilters({tenantFilter: true}, features, "places").map(
					(f) => f.id,
				),
			),
		).toEqual(["b"]);
		expect(
			runWithMapsightRuntime(scopeB, () =>
				applyFilters({tenantFilter: true}, features, "places").map(
					(f) => f.id,
				),
			),
		).toEqual(["a"]);
		expect(
			applyFilters({tenantFilter: true}, features, "places").map(
				(f) => f.id,
			),
		).toEqual(["a"]);
	});

	it("invalidates headless createFeatureSourceSelector and createFeatureListSelector caches across registries and filter mutations", () => {
		const featureSourceSelector = createFeatureSourceSelector();
		const featureListSelector = createFeatureListSelector({
			filter: false,
			sort: false,
		});

		const state = {
			app: {
				list: {},
				places: {},
			},
			tagFilter: {},
			[USER_GEOLOCATION]: {},
			[FEATURE_LIST]: {
				featureSource: "places",
			},
			[FEATURE_SOURCES]: {
				places: {
					type: "local",
					filters: ["tenantFilter"],
					featuresKey: "shared-headless-key",
					data: {
						type: "FeatureCollection",
						features: features.map((f) => ({
							...f,
							properties: {
								...f.properties,
								id: f.id,
								name: `Place ${String(f.id)}`,
							},
						})),
					},
					ids: ["a", "b"],
					lastUpdate: 1,
					lastActionType: null,
				},
			},
			tenantFilter: true,
		} as unknown as RootStateSlice;

		const registryA = createFilterRegistry({
			tenantFilter: (list) =>
				list.filter((f) => f.properties.tenant === "A"),
		});
		const registryB = createFilterRegistry({
			tenantFilter: (list) =>
				list.filter((f) => f.properties.tenant === "B"),
		});

		// Same state object across two registries must recompute both Reselect wrappers.
		const sourceA = runWithFilterRegistry(registryA, () =>
			featureSourceSelector(state),
		);
		const listA = runWithFilterRegistry(registryA, () =>
			featureListSelector(state),
		);
		expect(sourceA.featureSource?.ids).toEqual(["a"]);
		expect(listA.features.map((f) => f.id)).toEqual(["a"]);

		// Reference stability when registry and version are unchanged.
		expect(
			runWithFilterRegistry(registryA, () =>
				featureSourceSelector(state),
			),
		).toBe(sourceA);
		expect(
			runWithFilterRegistry(registryA, () => featureListSelector(state)),
		).toBe(listA);

		const sourceB = runWithFilterRegistry(registryB, () =>
			featureSourceSelector(state),
		);
		const listB = runWithFilterRegistry(registryB, () =>
			featureListSelector(state),
		);
		expect(sourceB.featureSource?.ids).toEqual(["b"]);
		expect(listB.features.map((f) => f.id)).toEqual(["b"]);

		// Mutating a filter inside registryA invalidates both Reselect wrappers for the same state.
		registryA.add("tenantFilter", (list) =>
			list.filter((f) => f.properties.tenant === "B"),
		);
		const sourceAMutated = runWithFilterRegistry(registryA, () =>
			featureSourceSelector(state),
		);
		const listAMutated = runWithFilterRegistry(registryA, () =>
			featureListSelector(state),
		);
		expect(sourceAMutated.featureSource?.ids).toEqual(["b"]);
		expect(listAMutated.features.map((f) => f.id)).toEqual(["b"]);
	});
});
