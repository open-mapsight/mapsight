import {useCallback, useEffect, useLayoutEffect, useRef, useState} from "react";

const useIsomorphicLayoutEffect =
	typeof window !== "undefined" ? useLayoutEffect : useEffect;

type StorageLike = {
	getItem(key: string): string | null;
	setItem(key: string, value: string): void;
};

function getStorage(): StorageLike | undefined {
	try {
		if (typeof window === "undefined") {
			return undefined;
		}
		// eslint-disable-next-line n/no-unsupported-features/node-builtins
		return window.localStorage;
	} catch {
		return undefined;
	}
}

function readStorageValue<T>(key: string, initialValue: T): T {
	try {
		const storage = getStorage();
		if (!storage) {
			return initialValue;
		}
		const item = storage.getItem(key);
		return item !== null ? (JSON.parse(item) as T) : initialValue;
	} catch {
		return initialValue;
	}
}

function writeStorageValue<T>(key: string, value: T): void {
	try {
		const storage = getStorage();
		if (!storage) {
			return;
		}
		storage.setItem(key, JSON.stringify(value));
	} catch {
		// Ignore storage security, quota, or serialization errors.
	}
}

/*
 * Sync state to local storage so that it persists through a page refresh. Usage is similar to useState except we pass in a
 * local storage key so that we can default to that value on page load instead of the specified initial value.
 */
function useLocalStorage<T = unknown>(
	key: string,
	initialValue: T,
): [T, (value: T | ((val: T) => T)) => void] {
	const [state, setState] = useState<{key: string; value: T}>(() => ({
		key,
		value: readStorageValue(key, initialValue),
	}));

	let storedValue = state.value;
	if (state.key !== key) {
		storedValue = readStorageValue(key, initialValue);
		setState({key, value: storedValue});
	}

	const latestRef = useRef<{key: string; value: T}>({
		key,
		value: storedValue,
	});
	useIsomorphicLayoutEffect(() => {
		latestRef.current = {key, value: storedValue};
	}, [key, storedValue]);

	const setValue = useCallback(
		(value: T | ((val: T) => T)) => {
			if (latestRef.current.key !== key) {
				// Ignore stale setters captured for a previous key so they never
				// clobber the active key's state or persist using another key's fallback.
				return;
			}

			const valueToStore =
				typeof value === "function"
					? (value as (val: T) => T)(latestRef.current.value)
					: value;

			latestRef.current = {key, value: valueToStore};
			writeStorageValue(key, valueToStore);
			setState((prev) =>
				prev.key === key ? {key, value: valueToStore} : prev,
			);
		},
		[key],
	);

	return [storedValue, setValue];
}

export default useLocalStorage;
