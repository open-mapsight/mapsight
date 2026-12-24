import type {Feature} from "geojson";

import {setData} from "@mapsight/core/lib/feature-sources/actions";
import {setLayerStyle} from "@mapsight/core/lib/map/actions";
import type EditorMixin from "@mapsight/core/mixins/EditorMixin";

import {observeState} from "@mapsight/lib-redux/observe-state";

import {
	getQueryStringParameter,
	getSafeOpenerDocument,
	isBoundOpenerDocumentActive,
	queryRemoteElement,
	readRemoteData,
	readRemoteDataGeoJson,
	writeRemoteElement,
} from "./helpers/adapter-utils.ts";
import featureCollectionToGeometryCollection from "./helpers/featureCollectionToGeometryCollection.ts";

const SELECTOR_DETOUR_GEOJSON = '[name*="data["][name*="][detour_geojson]"]';
const SELECTOR_GEOJSON = '[name*="data["][name*="][geojson]"]';
const SELECTOR_TYPE =
	'[name*="data["][name*="][tmc_event_code]"] option:checked';
const SELECTOR_TYPE_OVERRIDE = '[name*="data["][name*="][type_override]"]';
const SELECTOR_TYPE_IS_TEMPORARY_OVERRIDE =
	'[name*="data["][name*="][is_temporary_restriction_override]"]';
const POLL_INTERVAL_MS = 1000;

function getSourceType(): string {
	const href = typeof window !== "undefined" ? window.location?.href : "";
	return getQueryStringParameter(href || "", "type") || "main";
}

export function getInitialData() {
	const remoteDocument = getSafeOpenerDocument();
	return remoteDocument
		? readRemoteDataGeoJson(
				remoteDocument,
				getSourceType() === "detour"
					? SELECTOR_DETOUR_GEOJSON
					: SELECTOR_GEOJSON,
			)
		: undefined;
}

export function getMapsightIconId() {
	return getSourceType() === "detour" ? "umleitung" : "ort";
}

function calcFeatureProperties({
	type,
	typeOverride,
	isTemporaryRestriction,
	isTemporaryRestrictionOverride,
}: {
	type: string;
	typeOverride?: string;
	isTemporaryRestriction?: string;
	isTemporaryRestrictionOverride?: string;
}) {
	return {
		type: typeOverride && typeOverride !== "0" ? typeOverride : type,
		isTemporaryRestriction:
			isTemporaryRestrictionOverride === "1" ||
			(isTemporaryRestrictionOverride === "0" &&
				isTemporaryRestriction === "1"),
	};
}

function calcStyleParams({
	type,
	isTemporaryRestriction,
}: {
	type: string;
	isTemporaryRestriction?: boolean;
}) {
	return {
		style: "features",
		mapsightIconId:
			{
				constructionWork: "baustelle",
				situation: "meldung",
				event: "sport",
				closureOneway: "einbahnstrasse",
				closure: "vollsperrung",
				truckClosure: "lkwsperrung",
				narrowing: "fahrbahnverengung",
				contraflow: "gegenverkehr",
				trafficJam: "stau",
				widthLimit: "breitenbeschraenkung",
				heightLimit: "hoehenbeschraenkung",
				weightLimit: "tonnage",
				detour: "umleitung",
			}[type] || "meldung",
		isTemporaryRestriction: isTemporaryRestriction,
	};
}

export function setup(editor: EditorMixin): () => void {
	const boundDocument = getSafeOpenerDocument();
	if (!boundDocument) {
		return () => undefined;
	}

	const sourceType = getSourceType();
	const selectorData =
		sourceType === "detour" ? SELECTOR_DETOUR_GEOJSON : SELECTOR_GEOJSON;
	const boundTargetElement = queryRemoteElement(boundDocument, selectorData);

	let cacheStyle: string | null = null;
	let hasSyncedContextData = false;
	let cacheContextData: string | null = null;
	let tornDown = false;
	let intervalId: ReturnType<typeof setInterval> | undefined;

	const stopPolling = () => {
		if (intervalId !== undefined) {
			clearInterval(intervalId);
			intervalId = undefined;
		}
	};

	const startPolling = () => {
		if (!tornDown && intervalId === undefined) {
			intervalId = setInterval(syncFromRemote, POLL_INTERVAL_MS);
		}
	};

	const teardown = () => {
		if (tornDown) {
			return;
		}
		tornDown = true;

		stopPolling();
		unsubscribe();
		if (typeof window !== "undefined") {
			window.removeEventListener?.("pagehide", handlePageHide);
			window.removeEventListener?.("pageshow", handlePageShow);
		}
	};

	const handlePageHide = (event?: Event) => {
		if ((event as PageTransitionEvent | undefined)?.persisted) {
			stopPolling();
			return;
		}
		teardown();
	};

	const handlePageShow = (event?: Event) => {
		if (
			(event as PageTransitionEvent | undefined)?.persisted &&
			!tornDown
		) {
			syncFromRemote();
			startPolling();
		}
	};

	// Write-back only ever targets the GeoJSON element bound at setup. If none
	// was present, write-back stays disabled: re-querying later could pick up a
	// field that belongs to a different record in the same opener document.
	const unsubscribe = boundTargetElement
		? observeState(editor.store, editor.selectors.features!, (features) => {
				if (
					!isBoundOpenerDocumentActive(
						boundDocument,
						boundTargetElement,
					)
				) {
					teardown();
					return;
				}

				const geometryCollection =
					featureCollectionToGeometryCollection({
						type: "FeatureCollection",
						features: features as Feature[],
					});

				const serialized = JSON.stringify({
					type: "FeatureCollection",
					features: [
						{
							type: "Feature",
							geometry:
								geometryCollection.geometries.length === 1
									? geometryCollection.geometries[0]
									: geometryCollection,
							properties: {},
						},
					],
				});

				writeRemoteElement(boundTargetElement, serialized);
			})
		: () => undefined;

	const syncFromRemote = () => {
		if (!isBoundOpenerDocumentActive(boundDocument, boundTargetElement)) {
			teardown();
			return;
		}

		const store = editor.store;

		// update style
		const styleParams = calcStyleParams(
			calcFeatureProperties({
				// base fields
				type:
					readRemoteData(boundDocument, SELECTOR_TYPE, "data-type") ||
					"default",
				isTemporaryRestriction:
					readRemoteData(
						boundDocument,
						SELECTOR_TYPE,
						"data-is-temporary-restriction",
					) || undefined,

				// overrides
				typeOverride:
					readRemoteData(boundDocument, SELECTOR_TYPE_OVERRIDE) ||
					undefined,
				isTemporaryRestrictionOverride:
					readRemoteData(
						boundDocument,
						SELECTOR_TYPE_IS_TEMPORARY_OVERRIDE,
					) || undefined,
			}),
		);
		const newStyleParamsHash = JSON.stringify(styleParams);
		const styleChanged = cacheStyle !== newStyleParamsHash;

		if (styleChanged) {
			cacheStyle = newStyleParamsHash;
		}

		if (sourceType === "detour") {
			// context data layer — only dispatch when remote GeoJSON actually changed
			const rawContextData =
				readRemoteData(boundDocument, SELECTOR_GEOJSON) ?? null;
			if (!hasSyncedContextData || cacheContextData !== rawContextData) {
				hasSyncedContextData = true;
				cacheContextData = rawContextData;
				const contextData = readRemoteDataGeoJson(
					boundDocument,
					SELECTOR_GEOJSON,
				);
				store.dispatch(
					setData("featureSources", "context", contextData),
				);
			}

			if (styleChanged) {
				store.dispatch(setLayerStyle("map", "context", styleParams));
			}
		}

		if (sourceType === "main" && styleChanged) {
			if (editor.actions.setDisplayStyle) {
				store.dispatch(editor.actions.setDisplayStyle(styleParams));
			}
		}
	};

	syncFromRemote();
	if (!tornDown) {
		startPolling();
		if (typeof window !== "undefined") {
			window.addEventListener?.("pagehide", handlePageHide);
			window.addEventListener?.("pageshow", handlePageShow);
			try {
				window.focus?.();
			} catch {
				// Ignore focus restrictions in non-interactive environments.
			}
		}
	}

	return teardown;
}
