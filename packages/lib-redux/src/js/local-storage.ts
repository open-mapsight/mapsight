import type {Store} from "@reduxjs/toolkit";
import get from "lodash/get";
import set from "lodash/set";

import {observeState} from "./observe-state";

const MISSING_STORAGE_KEY_ERROR =
	"@mapsight/lib-redux: Cannot access local storage without a key. Please set a storage key using the `string: storageKey` property on `createStorage(string?: storageKey)` or using the `setStorageKey(string: storageKey)` method on an existing storage object.";

type StorageLike = {
	getItem(key: string): string | null;
	setItem(key: string, value: string): void;
};

type ReadStorageResult = {ok: true; value: unknown} | {ok: false};

function getLocalStorage(): StorageLike | null {
	if (typeof window === "undefined") {
		return null;
	}

	try {
		return typeof window.localStorage !== "undefined" &&
			window.localStorage !== null
			? window.localStorage
			: null;
	} catch {
		return null;
	}
}

function readLocalStorageState(key: string): ReadStorageResult {
	const storage = getLocalStorage();
	if (!storage) {
		return {ok: false};
	}

	let rawValue: string | null;
	try {
		rawValue = storage.getItem(key);
	} catch {
		return {ok: false};
	}

	if (!rawValue) {
		return {ok: true, value: null};
	}

	try {
		return {ok: true, value: JSON.parse(rawValue) as unknown};
	} catch {
		return {ok: true, value: null};
	}
}

/**
 * Creates a storage object to access local storage.
 *
 * @param [storageKey=null] key to be used in local storage
 * @returns storage adapter
 */
export function createStorage(storageKey: string | null = null) {
	function setStorageKey(k: string | null) {
		storageKey = k;
	}

	function getLocalStorageState(): unknown {
		if (!storageKey) {
			throw Error(MISSING_STORAGE_KEY_ERROR);
		}

		const result = readLocalStorageState(storageKey);
		return result.ok ? result.value : null;
	}

	function setLocalStorageState(state: unknown) {
		if (!storageKey) {
			throw Error(MISSING_STORAGE_KEY_ERROR);
		}

		const storage = getLocalStorage();
		if (!storage) {
			return;
		}

		try {
			storage.setItem(storageKey, JSON.stringify(state));
		} catch {
			// Ignore storage quota or access errors (e.g. Safari private mode).
		}
	}

	function updateLocalStorageState(
		path: Array<string> | string,
		value: unknown,
	) {
		if (!storageKey) {
			throw Error(MISSING_STORAGE_KEY_ERROR);
		}

		const result = readLocalStorageState(storageKey);
		if (!result.ok) {
			return;
		}

		const currentState = result.value;
		const nextBase: Record<string, unknown> =
			currentState !== null &&
			typeof currentState === "object" &&
			!Array.isArray(currentState)
				? (currentState as Record<string, unknown>)
				: {};

		setLocalStorageState(set(nextBase, path, value));
	}

	/**
	 * Observes and synchronizes the state of the given store with local storage.
	 *
	 * @see lodash/get for path definition
	 *
	 * @param store the store to observe
	 * @param paths array of path strings (string[]) or path arrays (string[][])
	 */
	function synchronizePathsToLocalStorage(
		store: Store,
		paths: Array<string | Array<string>>,
	) {
		if (!storageKey) {
			throw Error(MISSING_STORAGE_KEY_ERROR);
		}

		if (getLocalStorage()) {
			paths.forEach(function synchronizePathToLocalStorage(path) {
				observeState(
					store,
					(state): unknown => get(state, path),
					(value) => updateLocalStorageState(path, value),
				);
			});
		}
	}

	return {
		setStorageKey: setStorageKey,
		getLocalStorageState: getLocalStorageState,
		setLocalStorageState: setLocalStorageState,
		updateLocalStorageState: updateLocalStorageState,
		synchronizePathsToLocalStorage: synchronizePathsToLocalStorage,
	};
}
