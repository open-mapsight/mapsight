import type {Feature} from "geojson";

import type EditorMixin from "@mapsight/core/mixins/EditorMixin";

import {observeState} from "@mapsight/lib-redux/observe-state";

import {
	getSafeOpenerDocument,
	isBoundOpenerDocumentActive,
	queryRemoteElement,
	readRemoteData,
	readRemoteDataGeoJson,
	writeRemoteElement,
} from "./helpers/adapter-utils.ts";
import featureCollectionToGeometryCollection from "./helpers/featureCollectionToGeometryCollection.ts";

const SELECTOR_GEOJSON = '[name*="data["][name*="][geojson]"]';
const SELECTOR_TYPE = '[name*="data["][name*="][type]"] option:checked';
const POLL_INTERVAL_MS = 1000;

export function getInitialData() {
	const remoteDocument = getSafeOpenerDocument();
	return remoteDocument
		? readRemoteDataGeoJson(remoteDocument, SELECTOR_GEOJSON)
		: undefined;
}

export function getMapsightIconId() {
	return "ort";
}

function calcStyleParams({type}: {type: string}) {
	return {
		style: "features",
		mapsightIconId:
			{
				cam: "webcam",
			}[type] || "ort",
		isTemporaryRestriction: false,
	};
}

export function setup(editor: EditorMixin): () => void {
	const boundDocument = getSafeOpenerDocument();
	if (!boundDocument) {
		return () => undefined;
	}

	const boundGeoJsonElement = queryRemoteElement(
		boundDocument,
		SELECTOR_GEOJSON,
	);

	let cacheStyle: string | null = null;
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
	const unsubscribe = boundGeoJsonElement
		? observeState(
				editor.store,
				editor.selectors.features as (s: unknown) => Feature[],
				(features: Feature[]) => {
					if (
						!isBoundOpenerDocumentActive(
							boundDocument,
							boundGeoJsonElement,
						)
					) {
						teardown();
						return;
					}

					const geometryCollection =
						featureCollectionToGeometryCollection({
							type: "FeatureCollection",
							features: features,
						});

					const serialized = JSON.stringify(
						geometryCollection.geometries.length === 1
							? geometryCollection.geometries[0]
							: geometryCollection,
					);

					writeRemoteElement(boundGeoJsonElement, serialized);
				},
			)
		: () => undefined;

	const syncFromRemote = () => {
		if (!isBoundOpenerDocumentActive(boundDocument, boundGeoJsonElement)) {
			teardown();
			return;
		}

		// update style only when remote values actually changed
		const styleParams = calcStyleParams({
			type: readRemoteData(boundDocument, SELECTOR_TYPE) || "default",
		});
		const newStyleParamsHash = JSON.stringify(styleParams);
		if (cacheStyle !== newStyleParamsHash) {
			cacheStyle = newStyleParamsHash;
			if (editor.actions.setDisplayStyle) {
				editor.store.dispatch(
					editor.actions.setDisplayStyle(styleParams),
				);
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
