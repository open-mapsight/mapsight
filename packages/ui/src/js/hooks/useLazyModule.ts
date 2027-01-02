import {useEffect, useSyncExternalStore} from "react";

import type {LazyModule} from "../helpers/lazy-module";
import useCallbackRef from "./useCallbackRef";

/**
 * Loads the code as soon as `isNeeded` is true and returns it once it is there.
 * On the server and while hydrating it is never there.
 *
 * @param lazyModule the code
 * @param isNeeded whether to load it now
 * @param onFailure called if it cannot be loaded while it is needed. It is
 *   loaded again when `isNeeded` becomes true the next time.
 */
export default function useLazyModule<T>(
	lazyModule: LazyModule<T>,
	isNeeded: boolean,
	onFailure?: () => void,
): T | undefined {
	const handleFailure = useCallbackRef(onFailure);

	useEffect(() => {
		if (!isNeeded) {
			return;
		}
		let isCurrent = true;
		void lazyModule.load().then((code) => {
			if (!code && isCurrent) {
				handleFailure();
			}
		});
		return () => {
			isCurrent = false;
		};
	}, [handleFailure, isNeeded, lazyModule]);

	return useSyncExternalStore(
		lazyModule.subscribe,
		lazyModule.get,
		() => undefined,
	);
}
