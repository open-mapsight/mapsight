import type {Middleware} from "@reduxjs/toolkit";

import {
	LOAD_FEATURE_SOURCE_ERROR,
	LOAD_FEATURE_SOURCE_SUCCESS,
} from "@mapsight/core/lib/feature-sources/actions";
import {ERROR_COLD_CACHE} from "@mapsight/core/lib/feature-sources/selectors";
import type {FeatureSourcesState} from "@mapsight/core/lib/feature-sources/types";

/** One notification per transition. URLs and response bodies stay out of the event. */
export type SourceStatusEvent =
	| {type: "sourceError"; sourceId: string; httpStatus?: number}
	| {type: "sourceRecovered"; sourceId: string};

export type SourceStatusHandler = (event: SourceStatusEvent) => void;

type Completion = {
	type: string;
	id: string;
	requestId?: number;
	error?: unknown;
	meta?: {path?: Array<string | number>};
};

function isCompletion(action: unknown): action is Completion {
	return (
		typeof action === "object" &&
		action !== null &&
		"type" in action &&
		(action.type === LOAD_FEATURE_SOURCE_SUCCESS ||
			action.type === LOAD_FEATURE_SOURCE_ERROR)
	);
}

function sourceAt(state: unknown, controller: string, id: string) {
	const sources = (state as Record<string, FeatureSourcesState>)[controller];
	return sources?.[id];
}

export function createSourceStatusMiddleware(
	handler: SourceStatusHandler,
): Middleware {
	return (store) => {
		// Only failed sources need bookkeeping. The reducer already owns request ordering.
		const broken = new Map<string, {controller: string; id: string}>();
		const notify = (event: SourceStatusEvent) => {
			try {
				handler(event);
			} catch (error) {
				console.error("Mapsight source status handler failed:", error);
			}
		};
		return (next) => (action) => {
			const previous: unknown = store.getState();
			const result = next(action);
			const state: unknown = store.getState();
			if (previous === state) return result;
			for (const [key, {controller, id}] of broken) {
				if (sourceAt(state, controller, id)?.type !== "xhr-json")
					broken.delete(key);
			}
			if (!isCompletion(action)) return result;
			const controller = action.meta?.path?.[0];
			if (typeof controller !== "string") return result;
			const {id: sourceId, requestId, error} = action;
			const source = sourceAt(state, controller, sourceId);
			if (
				source?.type !== "xhr-json" ||
				source === sourceAt(previous, controller, sourceId) ||
				(requestId !== undefined && source.requestId !== requestId)
			)
				return result;
			const key = JSON.stringify([controller, sourceId]);
			if (action.type === LOAD_FEATURE_SOURCE_SUCCESS) {
				if (broken.delete(key))
					notify({type: "sourceRecovered", sourceId});
			} else if (
				!broken.has(key) &&
				!(error instanceof Error && error.message === ERROR_COLD_CACHE)
			) {
				broken.set(key, {controller, id: sourceId});
				const status =
					typeof error === "object" &&
					error !== null &&
					"status" in error
						? error.status
						: undefined;
				notify({
					type: "sourceError",
					sourceId,
					...(typeof status === "number" ? {httpStatus: status} : {}),
				});
			}
			return result;
		};
	};
}
