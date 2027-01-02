import {AsyncLocalStorage} from "node:async_hooks";
import {Writable} from "node:stream";

import {Suspense, use} from "react";
import {renderToPipeableStream, renderToString} from "react-dom/server";
import {Provider} from "react-redux";

import {configureStore} from "@reduxjs/toolkit";
import {cleanup, render} from "@testing-library/react";
import {afterEach, describe, expect, it} from "vitest";

import {createFilterRegistry} from "@mapsight/core/lib/filter/selectors";
import {ERROR_PERMISSION_DENIED} from "@mapsight/core/lib/user-geolocation/actions";
import type {EnhancedStore, Feature} from "@mapsight/core/types";

import CloseOverlayButton from "../components/close-overlay-button";
import useFeatureListFeatureSource from "../components/feature-list/hooks/useFeatureListFeatureSource";
import AppContext from "../components/helping/app-context";
import MapOverlayLogo from "../components/map-overlay/logo";
import MeasureDistanceButton from "../components/map-overlay/measure-distance-button";
import SharePositionLinkButton from "../components/map-overlay/share-position-link-button";
import MapsightIcon from "../components/mapsight-icon/mapsight-icon";
import PointInputControls from "../components/point-input";
import TimeFilter from "../components/time-filter";
import {siteConfig} from "../config";
import {
	FEATURE_LIST,
	FEATURE_SOURCES,
	MAP,
	TIME_FILTER,
} from "../config/constants/controllers";
import {geolocationErrorMessage} from "../helpers/geolocation-error-message";
import {
	getDictionary,
	getDocumentLanguage,
	registerTranslations,
	setDocumentLanguage,
} from "../helpers/i18n";
import {
	MapsightRuntimeProvider,
	type MapsightRuntimeScope,
	create,
	createDefaultSiteConfig,
	createMapsightRuntimeScope,
	getActiveMapsightRuntimeScope,
	runWithMapsightRuntime,
	setMapsightRuntimeScopeResolver,
	setSiteConfig,
	useMapsightRuntime,
	useSiteConfig,
	useTranslate,
} from "../index";
import {mergeCreateOptions} from "../merge-create-options";
import createLangPlugin from "../plugins/common/lang";

const initialDefaults = createDefaultSiteConfig();

function RuntimeProbe() {
	const t = useTranslate();
	const cfg = useSiteConfig();
	const runtime = useMapsightRuntime();
	return (
		<div
			data-lang={runtime?.language ?? ""}
			data-base-url={cfg.baseUrl}
			data-images-url={cfg.imagesUrl}
		>
			{`${t("shareLink")}|${t("marker", "en")}`}
		</div>
	);
}

afterEach(() => {
	setMapsightRuntimeScopeResolver(null);
	setDocumentLanguage("de");
	setSiteConfig({
		baseUrl: initialDefaults.baseUrl,
		imagesUrl: initialDefaults.imagesUrl,
		searchUrl: initialDefaults.searchUrl,
		searchQueryParameter: initialDefaults.searchQueryParameter,
		topOffsetForView: initialDefaults.topOffsetForView,
	});
	delete siteConfig.lang;
});

describe("MapsightRuntimeProvider and hooks", () => {
	it("renders isolated React trees concurrently without mutating module globals", async () => {
		const delay = (ms: number) =>
			new Promise<void>((resolve) => setTimeout(resolve, ms));

		const renderTenant = async (
			language: string,
			shareLabel: string,
			markerEnLabel: string,
			baseUrl: string,
			imagesUrl: string,
			waitMs: number,
		) => {
			const scope = createMapsightRuntimeScope({
				language,
				translations:
					language === "en"
						? {en: {shareLink: shareLabel, marker: markerEnLabel}}
						: {
								[language]: {shareLink: shareLabel},
								en: {marker: markerEnLabel},
							},
				siteConfig: {baseUrl, imagesUrl},
			});

			await delay(waitMs);

			return renderToString(
				<MapsightRuntimeProvider scope={scope}>
					<RuntimeProbe />
				</MapsightRuntimeProvider>,
			);
		};

		const [htmlA, htmlB] = await Promise.all([
			renderTenant(
				"de",
				"Link A teilen",
				"Marker A",
				"https://a.example",
				"/img-a/",
				10,
			),
			renderTenant(
				"en",
				"Share link B",
				"Marker B",
				"https://b.example",
				"/img-b/",
				5,
			),
		]);

		expect(htmlA).toContain('data-lang="de"');
		expect(htmlA).toContain('data-base-url="https://a.example"');
		expect(htmlA).toContain('data-images-url="/img-a/"');
		expect(htmlA).toContain("Link A teilen|Marker A");

		expect(htmlB).toContain('data-lang="en"');
		expect(htmlB).toContain('data-base-url="https://b.example"');
		expect(htmlB).toContain('data-images-url="/img-b/"');
		expect(htmlB).toContain("Share link B|Marker B");

		// Module defaults are completely untouched.
		expect(getDocumentLanguage()).toBe("de");
		expect(getDictionary().de?.shareLink).toBe("Link teilen");
		expect(getDictionary().en?.marker).toBe("Marker");
		expect(siteConfig.baseUrl).toBe(initialDefaults.baseUrl);
		expect(siteConfig.imagesUrl).toBe("/images/");
	});

	it("falls back to active AsyncLocalStorage scope and defaults outside MapsightRuntimeProvider", () => {
		const unscopedHtml = renderToString(<RuntimeProbe />);
		expect(unscopedHtml).toContain(
			`data-base-url="${initialDefaults.baseUrl}"`,
		);
		expect(unscopedHtml).toContain("Link teilen|Marker");

		const als = new AsyncLocalStorage<MapsightRuntimeScope>();
		setMapsightRuntimeScopeResolver(() => als.getStore());

		const scoped = createMapsightRuntimeScope({
			language: "en",
			translations: {en: {shareLink: "ALS Share"}},
			siteConfig: {baseUrl: "https://als.example", imagesUrl: "/als/"},
		});
		const scopedHtml = als.run(scoped, () =>
			renderToString(<RuntimeProbe />),
		);
		expect(scopedHtml).toContain('data-lang="en"');
		expect(scopedHtml).toContain('data-base-url="https://als.example"');
		expect(scopedHtml).toContain("ALS Share|Marker");
	});

	it("wires runtimeScope through create() and AppContext without mutating globals", () => {
		const scope = createMapsightRuntimeScope({
			translations: {
				en: {shareLink: "Custom AppContext Share"},
			},
		});

		const ctx = create(
			null,
			() => undefined,
			{},
			{
				renderer: (_container, props) =>
					renderToString(
						<AppContext {...props}>
							<RuntimeProbe />
						</AppContext>,
					),
				baseUrl: "https://ssr-app.example",
				imagesUrl: "/ssr-images/",
				lang: "en",
				plugins: [["lang", createLangPlugin()]],
				runtimeScope: scope,
			},
		);

		const html = ctx.render?.({}) as string;
		expect(html).toContain('data-lang="en"');
		expect(html).toContain('data-base-url="https://ssr-app.example"');
		expect(html).toContain('data-images-url="/ssr-images/"');
		expect(html).toContain("Custom AppContext Share|Marker");

		// Module globals remain untouched.
		expect(getDocumentLanguage()).toBe("de");
		expect(siteConfig.baseUrl).toBe(initialDefaults.baseUrl);
		expect(siteConfig.imagesUrl).toBe("/images/");
	});

	it("preserves exact runtimeScope identity across mergeCreateOptions, create(), ALS, and React Context", () => {
		const als = new AsyncLocalStorage<MapsightRuntimeScope>();
		setMapsightRuntimeScopeResolver(() => als.getStore());

		const scope = createMapsightRuntimeScope({
			language: "en",
			siteConfig: {baseUrl: "https://identity.example"},
		});

		const merged = mergeCreateOptions({}, {runtimeScope: scope});
		expect(merged.runtimeScope).toBe(scope);

		let seenInPlugin: MapsightRuntimeScope | undefined;

		function IdentityProbe({
			expectedScope,
		}: {
			expectedScope: MapsightRuntimeScope;
		}) {
			const ctxScope = useMapsightRuntime();
			const alsScope = getActiveMapsightRuntimeScope();
			const t = useTranslate();
			return (
				<span
					data-ctx-same={String(ctxScope === expectedScope)}
					data-als-same={String(alsScope === expectedScope)}
				>
					{t("shareLink")}
				</span>
			);
		}

		als.run(scope, () => {
			const ctx = create(
				null,
				() => undefined,
				{},
				{
					runtimeScope: scope,
					plugins: [
						[
							"probe",
							{
								afterCreate(pluginCtx) {
									seenInPlugin =
										pluginCtx.createOptions.runtimeScope;
									registerTranslations({
										en: {shareLink: "Live Identity Share"},
									});
								},
							},
						],
					],
					renderer: (_container, props) => {
						expect(props.runtimeScope).toBe(scope);
						return renderToString(
							<AppContext {...props}>
								<IdentityProbe expectedScope={scope} />
							</AppContext>,
						);
					},
				},
			);

			expect(ctx.createOptions.runtimeScope).toBe(scope);
			const html = ctx.render?.({}) as string;
			expect(html).toContain("Live Identity Share");
			expect(html).toContain('data-ctx-same="true"');
			expect(html).toContain('data-als-same="true"');
		});

		expect(seenInPlugin).toBe(scope);
	});

	it("preserves runtimeScope across async beforeRender plugins in renderAsync (explicit scope and concurrent ALS)", async () => {
		const delay = (ms: number) =>
			new Promise<void>((resolve) => setTimeout(resolve, ms));

		// 1. Explicit scope survives await in renderAsync even without ALS,
		// and also when entered via synchronous runWithMapsightRuntime().
		const syncEnteredScope = createMapsightRuntimeScope({
			language: "en",
			translations: {en: {shareLink: "Async Render Scope"}},
			siteConfig: {baseUrl: "https://async-sync.example"},
		});
		let afterRenderScope: MapsightRuntimeScope | undefined;
		const ctxSync = create(
			null,
			() => undefined,
			{},
			{
				plugins: [
					[
						"delayed",
						{
							async beforeRender() {
								await delay(5);
							},
							afterRender() {
								afterRenderScope =
									getActiveMapsightRuntimeScope();
							},
						},
					],
				],
				renderer: (_container, props) =>
					renderToString(
						<AppContext {...props}>
							<RuntimeProbe />
						</AppContext>,
					),
			},
		);

		const syncHtml = (await runWithMapsightRuntime(syncEnteredScope, () =>
			ctxSync.renderAsync?.({}),
		)) as string;
		expect(syncHtml).toContain("Async Render Scope");
		expect(syncHtml).toContain(
			'data-base-url="https://async-sync.example"',
		);
		expect(afterRenderScope).toBe(syncEnteredScope);

		// 2. Concurrent interleaved async plugins using imperative APIs after await stay isolated with ALS.
		const als = new AsyncLocalStorage<MapsightRuntimeScope>();
		setMapsightRuntimeScopeResolver(() => als.getStore());

		const runTenantAsync = (
			language: string,
			label: string,
			baseUrl: string,
			waitMs: number,
		) => {
			const scope = createMapsightRuntimeScope({language});
			return als.run(scope, async () => {
				const ctx = create(
					null,
					() => undefined,
					{},
					{
						runtimeScope: scope,
						plugins: [
							[
								"async-i18n",
								{
									async beforeRender() {
										await delay(waitMs);
										registerTranslations({
											[language]: {shareLink: label},
										});
										siteConfig.baseUrl = baseUrl;
									},
								},
							],
						],
						renderer: (_container, props) =>
							renderToString(
								<AppContext {...props}>
									<RuntimeProbe />
								</AppContext>,
							),
					},
				);
				return (await ctx.renderAsync?.({})) as string;
			});
		};

		const [htmlA, htmlB] = await Promise.all([
			runTenantAsync(
				"de",
				"Async Tenant A",
				"https://async-a.example",
				15,
			),
			runTenantAsync(
				"en",
				"Async Tenant B",
				"https://async-b.example",
				5,
			),
		]);

		expect(htmlA).toContain("Async Tenant A");
		expect(htmlA).toContain('data-base-url="https://async-a.example"');
		expect(htmlB).toContain("Async Tenant B");
		expect(htmlB).toContain('data-base-url="https://async-b.example"');
		expect(siteConfig.baseUrl).toBe(initialDefaults.baseUrl);
		expect(getDictionary().de?.shareLink).toBe("Link teilen");
	});

	it("isolates built-in UI components across concurrent renderToPipeableStream renders", async () => {
		function DelayedBuiltIns({ready}: {ready: Promise<void>}) {
			use(ready);
			return (
				<div>
					<CloseOverlayButton />
					<MapOverlayLogo />
					<MapsightIcon id="custom-marker" />
				</div>
			);
		}

		const streamRender = (scope: MapsightRuntimeScope, delayMs: number) => {
			const ready = new Promise<void>((resolve) => {
				setTimeout(resolve, delayMs);
			});
			return new Promise<string>((resolve, reject) => {
				const chunks: string[] = [];
				const writable = new Writable({
					write(chunk, _encoding, callback) {
						chunks.push(
							typeof chunk === "string"
								? chunk
								: Buffer.from(chunk).toString("utf8"),
						);
						callback();
					},
					final(callback) {
						resolve(chunks.join(""));
						callback();
					},
				});

				const {pipe} = renderToPipeableStream(
					<MapsightRuntimeProvider scope={scope}>
						<Suspense fallback={<span>loading</span>}>
							<DelayedBuiltIns ready={ready} />
						</Suspense>
					</MapsightRuntimeProvider>,
					{
						onAllReady() {
							pipe(writable);
						},
						onError(error) {
							reject(
								error instanceof Error
									? error
									: new Error(String(error)),
							);
						},
					},
				);
			});
		};

		const scopeA = createMapsightRuntimeScope({
			language: "de",
			translations: {
				de: {
					close: "Tenant A schließen",
					"ui.map-overlay.logo.copyright": "Tenant A Logo",
				},
			},
			siteConfig: {imagesUrl: "/tenant-a-img/"},
		});

		const scopeB = createMapsightRuntimeScope({
			language: "en",
			translations: {
				en: {
					close: "Close Tenant B",
					"ui.map-overlay.logo.copyright": "Tenant B Logo",
				},
			},
			siteConfig: {imagesUrl: "/tenant-b-img/"},
		});

		const [htmlA, htmlB] = await Promise.all([
			streamRender(scopeA, 20),
			streamRender(scopeB, 5),
		]);

		expect(htmlA).toContain("Tenant A schließen");
		expect(htmlA).toContain("Tenant A Logo");
		expect(htmlA).toContain("ms3-logo--de");
		expect(htmlA).toContain(
			"/tenant-a-img/mapsight-icons/custom-marker-plain.png",
		);
		expect(htmlA).not.toContain("Close Tenant B");
		expect(htmlA).not.toContain("/tenant-b-img/");

		expect(htmlB).toContain("Close Tenant B");
		expect(htmlB).toContain("Tenant B Logo");
		expect(htmlB).toContain("ms3-logo--en");
		expect(htmlB).toContain(
			"/tenant-b-img/mapsight-icons/custom-marker-plain.png",
		);
		expect(htmlB).not.toContain("Tenant A schließen");
		expect(htmlB).not.toContain("/tenant-a-img/");

		// Module globals remain completely untouched.
		expect(getDocumentLanguage()).toBe("de");
		expect(siteConfig.imagesUrl).toBe("/images/");
	});

	it("isolates useFeatureListFeatureSource filterRegistry across concurrent renderToPipeableStream renders without ALS", async () => {
		const features: Array<Feature> = [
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

		const store = configureStore({
			reducer: (state: Record<string, unknown> = {}) => state,
			preloadedState: {
				[FEATURE_LIST]: {
					featureSource: "places",
				},
				[FEATURE_SOURCES]: {
					places: {
						type: "local",
						filters: ["tenantFilter"],
						featuresKey: "stream-filter-key",
						data: {
							type: "FeatureCollection",
							features,
						},
						ids: ["a", "b"],
						lastUpdate: 1,
						lastActionType: null,
					},
				},
				tenantFilter: true,
			},
		});

		function FeatureSourceProbe({ready}: {ready: Promise<void>}) {
			use(ready);
			const {featureSource} = useFeatureListFeatureSource();
			const ids = (featureSource?.data?.features ?? [])
				.map((f) => String(f.id))
				.join(",");
			return <div data-feature-ids={ids}>{ids}</div>;
		}

		const streamRender = (scope: MapsightRuntimeScope, delayMs: number) => {
			const ready = new Promise<void>((resolve) => {
				setTimeout(resolve, delayMs);
			});
			return new Promise<string>((resolve, reject) => {
				const chunks: string[] = [];
				const writable = new Writable({
					write(chunk, _encoding, callback) {
						chunks.push(
							typeof chunk === "string"
								? chunk
								: Buffer.from(chunk).toString("utf8"),
						);
						callback();
					},
					final(callback) {
						resolve(chunks.join(""));
						callback();
					},
				});

				const {pipe} = renderToPipeableStream(
					<Provider store={store}>
						<MapsightRuntimeProvider scope={scope}>
							<Suspense fallback={<span>loading</span>}>
								<FeatureSourceProbe ready={ready} />
							</Suspense>
						</MapsightRuntimeProvider>
					</Provider>,
					{
						onAllReady() {
							pipe(writable);
						},
						onError(error) {
							reject(
								error instanceof Error
									? error
									: new Error(String(error)),
							);
						},
					},
				);
			});
		};

		const scopeA = createMapsightRuntimeScope({
			filterRegistry: createFilterRegistry({
				tenantFilter: (list) =>
					list.filter((f) => f.properties?.tenant === "A"),
			}),
		});
		const scopeB = createMapsightRuntimeScope({
			filterRegistry: createFilterRegistry({
				tenantFilter: (list) =>
					list.filter((f) => f.properties?.tenant === "B"),
			}),
		});

		const [htmlA, htmlB] = await Promise.all([
			streamRender(scopeA, 20),
			streamRender(scopeB, 5),
		]);

		expect(htmlA).toContain('data-feature-ids="a"');
		expect(htmlA).not.toContain('data-feature-ids="a,b"');
		expect(htmlA).not.toContain('data-feature-ids="b"');

		expect(htmlB).toContain('data-feature-ids="b"');
		expect(htmlB).not.toContain('data-feature-ids="a,b"');
		expect(htmlB).not.toContain('data-feature-ids="a"');
	});

	it("isolates TimeFilter, PointInputControls, and geolocation error translations across concurrent renderToPipeableStream renders without ALS", async () => {
		const baseStore = configureStore({
			reducer: (state: Record<string, unknown> = {}) => state,
			preloadedState: {
				[MAP]: {layers: {}, interactions: {}},
				[FEATURE_SOURCES]: {},
				[TIME_FILTER]: {fromDate: null, toDate: null},
			},
		});
		const store = Object.assign(baseStore, {
			getController: () => ({getMap: () => null}),
		}) as unknown as EnhancedStore;

		function DelayedControls({ready}: {ready: Promise<void>}) {
			use(ready);
			const translate = useTranslate();
			return (
				<div>
					<TimeFilter />
					<PointInputControls
						featureSourceId="editor"
						help="inline"
					/>
					<p data-geo-error="">
						{geolocationErrorMessage(
							ERROR_PERMISSION_DENIED,
							translate,
						)}
					</p>
				</div>
			);
		}

		const streamRender = (scope: MapsightRuntimeScope, delayMs: number) => {
			const ready = new Promise<void>((resolve) => {
				setTimeout(resolve, delayMs);
			});
			return new Promise<string>((resolve, reject) => {
				const chunks: string[] = [];
				const writable = new Writable({
					write(chunk, _encoding, callback) {
						chunks.push(
							typeof chunk === "string"
								? chunk
								: Buffer.from(chunk).toString("utf8"),
						);
						callback();
					},
					final(callback) {
						resolve(chunks.join(""));
						callback();
					},
				});

				const {pipe} = renderToPipeableStream(
					<Provider store={store}>
						<MapsightRuntimeProvider scope={scope}>
							<Suspense fallback={<span>loading</span>}>
								<DelayedControls ready={ready} />
							</Suspense>
						</MapsightRuntimeProvider>
					</Provider>,
					{
						onAllReady() {
							pipe(writable);
						},
						onError(error) {
							reject(
								error instanceof Error
									? error
									: new Error(String(error)),
							);
						},
					},
				);
			});
		};

		const scopeA = createMapsightRuntimeScope({
			language: "de",
			translations: {
				de: {
					"ui.time-filter.span": "Zeitraum Tenant A",
					show: "Tenant A anzeigen",
					"ui.point-input.instructions": "Punkt Tenant A",
					"ui.point-input.confirm": "Tenant A bestätigen",
					"ui.user-geolocation.error.permissionDenied":
						"Standort Tenant A verweigert",
				},
			},
		});
		const scopeB = createMapsightRuntimeScope({
			language: "en",
			translations: {
				en: {
					"ui.time-filter.span": "Tenant B Range",
					show: "Show Tenant B",
					"ui.point-input.instructions": "Tenant B Point",
					"ui.point-input.confirm": "Confirm Tenant B",
					"ui.user-geolocation.error.permissionDenied":
						"Tenant B location denied",
				},
			},
		});

		const [htmlA, htmlB] = await Promise.all([
			streamRender(scopeA, 20),
			streamRender(scopeB, 5),
		]);

		expect(htmlA).toContain("Zeitraum Tenant A");
		expect(htmlA).toContain("Tenant A anzeigen");
		expect(htmlA).toContain("Punkt Tenant A");
		expect(htmlA).toContain("Tenant A bestätigen");
		expect(htmlA).toContain("Standort Tenant A verweigert");
		expect(htmlA).not.toContain("Tenant B Range");
		expect(htmlA).not.toContain("Confirm Tenant B");
		expect(htmlA).not.toContain("Tenant B location denied");

		expect(htmlB).toContain("Tenant B Range");
		expect(htmlB).toContain("Show Tenant B");
		expect(htmlB).toContain("Tenant B Point");
		expect(htmlB).toContain("Confirm Tenant B");
		expect(htmlB).toContain("Tenant B location denied");
		expect(htmlB).not.toContain("Zeitraum Tenant A");
		expect(htmlB).not.toContain("Tenant A bestätigen");
		expect(htmlB).not.toContain("Standort Tenant A verweigert");

		// Module globals remain untouched.
		expect(getDocumentLanguage()).toBe("de");
	});

	it("re-evaluates SharePositionLinkButton and MeasureDistanceButton features when MapsightRuntimeProvider switches scope with unchanged Redux state", () => {
		const pluginA = "sharePositionLink";
		const pluginM = "measureDistance";
		const sharePointA: Feature = {
			type: "Feature",
			id: "pt-a",
			geometry: {type: "Point", coordinates: [10, 20]},
			properties: {tenant: "a"},
		};
		const sharePointB: Feature = {
			type: "Feature",
			id: "pt-b",
			geometry: {type: "Point", coordinates: [30, 40]},
			properties: {tenant: "b"},
		};
		const lineA: Feature = {
			type: "Feature",
			id: "line-a",
			geometry: {
				type: "LineString",
				coordinates: [
					[0, 0],
					[0, 0.001],
				],
			},
			properties: {tenant: "a"},
		};
		const lineB: Feature = {
			type: "Feature",
			id: "line-b",
			geometry: {
				type: "LineString",
				coordinates: [
					[0, 0],
					[0, 0.1],
				],
			},
			properties: {tenant: "b"},
		};

		const initialState = {
			[FEATURE_SOURCES]: {
				[`${pluginA}_featureSource`]: {
					type: "local",
					filters: ["tenantFilter"],
					featuresKey: "share-position-key",
					data: {
						type: "FeatureCollection",
						features: [sharePointA, sharePointB],
					},
					ids: ["pt-a", "pt-b"],
					lastUpdate: 1,
					lastActionType: null,
				},
				[`${pluginM}_featureSource`]: {
					type: "local",
					filters: ["tenantFilter"],
					featuresKey: "measure-distance-key",
					data: {
						type: "FeatureCollection",
						features: [lineA, lineB],
					},
					ids: ["line-a", "line-b"],
					lastUpdate: 1,
					lastActionType: null,
				},
			},
			tenantFilter: true,
			[MAP]: {
				interactions: {},
			},
		};

		const baseStore = configureStore({
			reducer: (state: typeof initialState = initialState) => state,
		});
		const store = Object.assign(baseStore, {
			getController: () => ({getMap: () => undefined}),
		}) as unknown as EnhancedStore;

		const registryA = createFilterRegistry();
		registryA.add("tenantFilter", (features) =>
			features.filter((f) => f.properties?.tenant === "a"),
		);
		const registryB = createFilterRegistry();
		registryB.add("tenantFilter", (features) =>
			features.filter((f) => f.properties?.tenant === "b"),
		);

		const scopeA = createMapsightRuntimeScope({
			language: "en",
			filterRegistry: registryA,
		});
		const scopeB = createMapsightRuntimeScope({
			language: "en",
			filterRegistry: registryB,
		});

		const {container, rerender} = render(
			<Provider store={store}>
				<MapsightRuntimeProvider scope={scopeA}>
					<SharePositionLinkButton opened />
					<MeasureDistanceButton opened />
				</MapsightRuntimeProvider>
			</Provider>,
		);

		try {
			const inputA = container.querySelector<HTMLInputElement>(
				'input[type="text"], input[readonly], input',
			);
			expect(inputA?.value).toContain("#lm=20/10");
			const textA = container.textContent ?? "";

			// Switch MapsightRuntimeProvider scope in place WITHOUT remounting or mutating Redux state.
			rerender(
				<Provider store={store}>
					<MapsightRuntimeProvider scope={scopeB}>
						<SharePositionLinkButton opened />
						<MeasureDistanceButton opened />
					</MapsightRuntimeProvider>
				</Provider>,
			);

			const inputB = container.querySelector<HTMLInputElement>(
				'input[type="text"], input[readonly], input',
			);
			expect(inputB?.value).toContain("#lm=40/30");
			expect(inputB?.value).not.toContain("#lm=20/10");
			const textB = container.textContent ?? "";
			expect(textB).not.toBe(textA);
		} finally {
			cleanup();
		}
	});
});
