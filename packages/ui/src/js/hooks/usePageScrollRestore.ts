import {useCallback, useLayoutEffect, useRef} from "react";

/**
 * Remembers the page's scroll position while an overlay is `active`. Mobile
 * browsers may scroll the page behind a fixed overlay, for example to reveal
 * a focused field.
 *
 * Returns a function to call before closing when the page should go back to
 * where it was, for example when the user dismisses the overlay. A close that
 * moves on (to another view or a selected result) leaves the page as it is.
 */
export default function usePageScrollRestore(active: boolean): () => void {
	const restore = useRef(false);

	useLayoutEffect(() => {
		if (!active) {
			return undefined;
		}
		restore.current = false;
		const top = window.scrollY;
		return () => {
			if (restore.current && window.scrollY !== top) {
				window.scrollTo({top, behavior: "instant"});
			}
		};
	}, [active]);

	return useCallback(() => {
		restore.current = true;
	}, []);
}
