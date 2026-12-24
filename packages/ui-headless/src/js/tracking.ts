import type {Middleware} from "@reduxjs/toolkit";

import {
	LOAD_FEATURE_SOURCE,
	LOAD_FEATURE_SOURCE_ERROR,
	LOAD_FEATURE_SOURCE_SUCCESS,
} from "@mapsight/core/lib/feature-sources/actions";
import {ERROR_COLD_CACHE} from "@mapsight/core/lib/feature-sources/selectors";
import type {FeatureSourcesState} from "@mapsight/core/lib/feature-sources/types";

/** Action type of {@link track}. No reducer handles it. */
export const TRACK = "MAPSIGHT_TRACK";

export type MapsightSearchEvent = {
	type: "search";
	/** `list`: the feature list text filter. `map`: the place/address search. */
	source: "list" | "map";
	query: string;
};

/** A feature source with a URL stopped working. Sent once, not per retry. */
export type MapsightSourceErrorEvent = {
	type: "sourceError";
	/** Id of the feature source. Its URL is left out, as it can contain a key. */
	sourceId: string;
	/** Missing if there was no answer or if the data could not be read. */
	httpStatus?: number;
};

/** A feature source loads again after a `sourceError`. */
export type MapsightSourceRecoveredEvent = {
	type: "sourceRecovered";
	sourceId: string;
};

/**
 * Something a host may want to record in its analytics or monitoring.
 * Mapsight never sends these anywhere itself: a host receives them through a
 * `tracking` handler and forwards them to the tool it uses. New versions can
 * add events, so check `type` before you use an event.
 */
export type MapsightTrackingEvent =
	| MapsightSearchEvent
	| MapsightSourceErrorEvent
	| MapsightSourceRecoveredEvent;

export type MapsightTrackingHandler = (event: MapsightTrackingEvent) => void;

export type TrackAction = {type: typeof TRACK; event: MapsightTrackingEvent};

/** Report a tracking event. Dispatch it where the user action happens. */
export function track(event: MapsightTrackingEvent): TrackAction {
	return {type: TRACK, event};
}

export function isTrackAction(action: unknown): action is TrackAction {
	return (
		typeof action === "object" &&
		action !== null &&
		(action as {type?: unknown}).type === TRACK
	);
}

type LoadAction = {
	type: string;
	id: string;
	requestId?: number;
	error?: unknown;
	meta?: {path?: Array<string | number>};
};

const isLoadAction = (action: unknown): action is LoadAction =>
	typeof action === "object" &&
	action !== null &&
	[
		LOAD_FEATURE_SOURCE,
		LOAD_FEATURE_SOURCE_ERROR,
		LOAD_FEATURE_SOURCE_SUCCESS,
	].includes((action as {type?: string}).type ?? "");

function getHttpStatus(error: unknown): number | undefined {
	const status =
		typeof error === "object" && error !== null && "status" in error
			? error.status
			: undefined;
	return typeof status === "number" ? status : undefined;
}

/** Turns the results of all loads into one event per change between working and broken. */
function createSourceMonitor() {
	const latestRequests = new Map<string, number | undefined>();
	const broken = new Set<string>();

	const pruneKeys = (
		keys: Iterable<string>,
		state: Record<string, unknown>,
		remove: (key: string) => void,
	) => {
		for (const key of keys) {
			const [controllerName, sourceId] = JSON.parse(key) as [
				string,
				string,
			];
			const sources = state[controllerName] as
				Record<string, unknown> | undefined;
			if (!sources || !(sourceId in sources)) {
				remove(key);
			}
		}
	};

	return {
		onAction(
			action: LoadAction,
			state: Record<string, unknown>,
		): MapsightTrackingEvent | undefined {
			const {id: sourceId, requestId, error} = action;
			const controllerName = String(action.meta?.path?.[0]);
			const key = JSON.stringify([controllerName, sourceId]);

			if (action.type === LOAD_FEATURE_SOURCE) {
				latestRequests.set(key, requestId);
				return undefined;
			}

			const sources = state[controllerName] as
				FeatureSourcesState | undefined;
			if (
				// Other sources have no server that could be down.
				sources?.[sourceId]?.type !== "xhr-json" ||
				// The store drops the result of a replaced request.
				(requestId !== undefined &&
					latestRequests.get(key) !== requestId)
			) {
				return undefined;
			}

			if (action.type === LOAD_FEATURE_SOURCE_SUCCESS) {
				return broken.delete(key)
					? {type: "sourceRecovered", sourceId}
					: undefined;
			}
			if (
				broken.has(key) ||
				// The host asked for cached data only.
				(error instanceof Error && error.message === ERROR_COLD_CACHE)
			) {
				return undefined;
			}
			broken.add(key);
			const httpStatus = getHttpStatus(error);
			return {
				type: "sourceError",
				sourceId,
				...(httpStatus === undefined ? {} : {httpStatus}),
			};
		},
		prune(state: Record<string, unknown>) {
			if (latestRequests.size > 0) {
				pruneKeys([...latestRequests.keys()], state, (key) =>
					latestRequests.delete(key),
				);
			}
			if (broken.size > 0) {
				pruneKeys([...broken], state, (key) => broken.delete(key));
			}
		},
	};
}

/**
 * Redux middleware that passes every {@link track} event and every change
 * between working and broken feature sources to `handler`. The action
 * continues down the chain, so devtools and other middleware still see it. A
 * throwing handler is logged and never breaks the dispatch.
 */
export function createTrackingMiddleware(
	handler: MapsightTrackingHandler,
): Middleware {
	return (store) => {
		const monitorSource = createSourceMonitor();

		return (next) => (action) => {
			const event = isTrackAction(action)
				? action.event
				: isLoadAction(action)
					? monitorSource.onAction(
							action,
							store.getState() as Record<string, unknown>,
						)
					: undefined;
			if (event) {
				try {
					handler(event);
				} catch (error) {
					console.error("Mapsight tracking handler failed:", error);
				}
			}
			const result = next(action);
			monitorSource.prune(store.getState() as Record<string, unknown>);
			return result;
		};
	};
}
