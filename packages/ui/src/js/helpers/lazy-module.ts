/** Code that is loaded when it is needed for the first time. */
export type LazyModule<T> = {
	/** The code, once it is there. */
	get: () => T | undefined;
	/**
	 * Resolves to `undefined` if the code cannot be loaded, for example offline
	 * or after a new deployment. The next call tries again.
	 */
	load: () => Promise<T | undefined>;
	/** Whether the last attempt failed. */
	hasFailed: () => boolean;
	/** Calls the listener when the code is there. */
	subscribe: (listener: () => void) => () => void;
};

/**
 * Unlike `React.lazy`, a failure does not throw during rendering and is not
 * final. Code that is already there renders at once, without a fallback.
 *
 * @param name what is missing if the code cannot be loaded, for the log
 * @param importCode `() => import("…")`
 */
export function createLazyModule<T>(
	name: string,
	importCode: () => Promise<T>,
): LazyModule<T> {
	const listeners = new Set<() => void>();
	let code: T | undefined;
	let loading: Promise<T | undefined> | undefined;
	let failed = false;

	return {
		get: () => code,
		load: () =>
			(loading ??= importCode().then(
				(loaded) => {
					code = loaded;
					failed = false;
					listeners.forEach((listener) => listener());
					return loaded;
				},
				(error: unknown) => {
					// Once is enough while the connection is gone.
					if (!failed) {
						console.error(
							`mapsight ui: could not load the ${name}`,
							error,
						);
					}
					failed = true;
					loading = undefined;
					return undefined;
				},
			)),
		hasFailed: () => failed,
		subscribe: (listener) => {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
	};
}
