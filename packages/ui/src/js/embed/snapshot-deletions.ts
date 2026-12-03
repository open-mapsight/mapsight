import isPlainObject from "lodash/isPlainObject";

const SNAPSHOT_KEY = "__mapsightSsrSnapshot";

function isRecord(value: unknown): value is Record<string, unknown> {
	return isPlainObject(value);
}

function isContainer(value: unknown): value is Record<string, unknown> {
	return Array.isArray(value) || isRecord(value);
}

/**
 * `applySnapshotFeatureArrays` replaces these arrays wholesale, so diffing
 * their elements by index would only add redundant paths.
 */
function isFeatureArrayPath(path: string[]) {
	return (
		path.length === 4 &&
		path[0] === "featureSources" &&
		path[2] === "data" &&
		path[3] === "features"
	);
}

function collectDeletedPaths(
	initial: unknown,
	current: unknown,
	parentPath: string[],
	paths: string[][],
) {
	if (
		initial === current ||
		isFeatureArrayPath(parentPath) ||
		!isContainer(initial) ||
		!isContainer(current) ||
		Array.isArray(initial) !== Array.isArray(current)
	) {
		return;
	}

	for (const key of Object.keys(initial)) {
		if (Object.hasOwn(current, key)) {
			collectDeletedPaths(
				initial[key],
				current[key],
				[...parentPath, key],
				paths,
			);
		} else if (!Array.isArray(current)) {
			paths.push([...parentPath, key]);
		}
	}
}

export function markServerSnapshot(
	serialized: unknown,
	initial: unknown,
	current: unknown,
) {
	if (!isRecord(serialized) || !isRecord(initial) || !isRecord(current)) {
		return serialized;
	}

	const deletedPaths: string[][] = [];
	// Compare live state before JSON and index compaction omit values. Start
	// within the server's registered slices to preserve client-only slices.
	for (const slice of Object.keys(current)) {
		if (Object.hasOwn(initial, slice)) {
			collectDeletedPaths(
				initial[slice],
				current[slice],
				[slice],
				deletedPaths,
			);
		}
	}
	return {...serialized, [SNAPSHOT_KEY]: {version: 1, deletedPaths}};
}

function isDeletionPath(value: unknown): value is string[] {
	return (
		Array.isArray(value) &&
		value.length >= 2 &&
		value.every((key: unknown) => typeof key === "string")
	);
}

/**
 * Removes the snapshot marker from `state` and returns its deleted paths, or
 * `undefined` when there is no marker or its shape is not recognized. An
 * unrecognized marker is still removed so it never reaches the store.
 */
export function extractSnapshotDeletions(state: Record<string, unknown>) {
	if (!Object.hasOwn(state, SNAPSHOT_KEY)) {
		return undefined;
	}
	const marker = state[SNAPSHOT_KEY];
	delete state[SNAPSHOT_KEY];
	if (
		!isRecord(marker) ||
		marker.version !== 1 ||
		!Array.isArray(marker.deletedPaths)
	) {
		return undefined;
	}
	return marker.deletedPaths.filter(isDeletionPath);
}

function featureSourcesOf(state: unknown) {
	return isRecord(state) && isRecord(state.featureSources)
		? state.featureSources
		: undefined;
}

/** Feature membership in a complete snapshot is authoritative. */
export function applySnapshotFeatureArrays(state: unknown, snapshot: unknown) {
	const targetSources = featureSourcesOf(state);
	const serverSources = featureSourcesOf(snapshot);
	if (!targetSources || !serverSources) {
		return;
	}

	for (const [id, source] of Object.entries(serverSources)) {
		const target = Object.hasOwn(targetSources, id)
			? targetSources[id]
			: undefined;
		if (
			isRecord(source) &&
			isRecord(source.data) &&
			Array.isArray(source.data.features) &&
			isRecord(target) &&
			isRecord(target.data)
		) {
			target.data.features = source.data.features;
		}
	}
}

export function applySnapshotDeletions(state: unknown, paths: string[][]) {
	for (const path of paths) {
		const parent = path
			.slice(0, -1)
			.reduce<unknown>(
				(value, key) =>
					isContainer(value) && Object.hasOwn(value, key)
						? value[key]
						: undefined,
				state,
			);
		const key = path[path.length - 1];
		if (
			key !== undefined &&
			isRecord(parent) &&
			Object.hasOwn(parent, key)
		) {
			delete parent[key];
		}
	}
}
