import {DETAILS_CONTENT_STATE_KEY} from "../config/constants/app";
import {extractSnapshotDeletions} from "./snapshot-deletions";

export type SanitizeRehydratedStateResult = {
	state: unknown;
	/** Sources that were loading when the server rendered. */
	loadingFeatureSourceIds: string[];
	/** Those of them that the client has to load, because they have no data. */
	resumeFeatureSourceIds: string[];
	/** Present for complete server snapshots, even when there are no deleted keys. */
	deletedPaths?: string[][];
};

/**
 * In-flight SSR work does not exist after hydrate. Clear loading flags so the
 * client can start those fetches again instead of waiting forever.
 */
export function sanitizeRehydratedState(
	state: unknown,
): SanitizeRehydratedStateResult {
	if (state === null || typeof state !== "object") {
		return {
			state,
			loadingFeatureSourceIds: [],
			resumeFeatureSourceIds: [],
		};
	}

	const next = structuredClone(state) as Record<string, unknown>;
	const deletedPaths = extractSnapshotDeletions(next);
	const sourceIds = clearFeatureSourceLoading(next);
	clearInFlightAppFetches(next.app);
	return {state: next, ...sourceIds, deletedPaths};
}

/**
 * The state that the server rendered from, for the first render of the client.
 * A source without data and without the loading flag would show an empty list.
 */
export function withLoadingFeatureSources<T>(state: T, ids: string[]): T {
	const sources = (state as {featureSources?: Record<string, object>})
		.featureSources;
	if (!sources || ids.length === 0) {
		return state;
	}
	const loadingSources = ids
		.filter((id) => Object.hasOwn(sources, id))
		.map((id) => [id, {...sources[id], isLoading: true}] as const);
	return {
		...state,
		featureSources: {...sources, ...Object.fromEntries(loadingSources)},
	};
}

function clearFeatureSourceLoading(state: Record<string, unknown>) {
	const loadingFeatureSourceIds: string[] = [];
	const resumeFeatureSourceIds: string[] = [];
	const sources = state.featureSources;
	if (sources === null || typeof sources !== "object") {
		return {loadingFeatureSourceIds, resumeFeatureSourceIds};
	}

	for (const [id, raw] of Object.entries(sources)) {
		if (raw === null || typeof raw !== "object") {
			continue;
		}
		const source = raw as Record<string, unknown>;
		if (source.isLoading !== true) {
			continue;
		}
		source.isLoading = false;
		loadingFeatureSourceIds.push(id);
		if (shouldResumeFeatureSource(source)) {
			resumeFeatureSourceIds.push(id);
		}
	}

	return {
		loadingFeatureSourceIds,
		resumeFeatureSourceIds: resumeIdsMembersFirst(
			resumeFeatureSourceIds,
			sources,
		),
	};
}

function shouldResumeFeatureSource(source: Record<string, unknown>): boolean {
	if (source.data != null) {
		return false;
	}
	if (source.error !== undefined && source.error !== null) {
		return false;
	}
	if (source.type === "xhr-json" || source.type === "combined") {
		return true;
	}
	return typeof source.url === "string" && source.url !== "";
}

function resumeIdsMembersFirst(ids: string[], sources: object): string[] {
	const typeOf = (id: string) => {
		const source = (sources as Record<string, {type?: unknown}>)[id];
		return source?.type;
	};
	return [
		...ids.filter((id) => typeOf(id) !== "combined"),
		...ids.filter((id) => typeOf(id) === "combined"),
	];
}

/** Changes `app`. */
export function clearInFlightAppFetches(app: unknown): void {
	if (app === null || typeof app !== "object") {
		return;
	}
	const nextApp = app as Record<string, unknown>;
	resetLoadingFetchSlot(nextApp, DETAILS_CONTENT_STATE_KEY);
	resetLoadingFetchSlot(nextApp, "searchResult");
}

function resetLoadingFetchSlot(
	app: Record<string, unknown>,
	key: string,
): void {
	const slot = app[key];
	if (slot === null || typeof slot !== "object") {
		return;
	}
	const fetchSlot = slot as Record<string, unknown>;
	if (fetchSlot.status !== "loading" && fetchSlot.isLoading !== true) {
		return;
	}
	app[key] = {
		...fetchSlot,
		status: null,
		isLoading: false,
		url: null,
		data: null,
		error: null,
	};
}
