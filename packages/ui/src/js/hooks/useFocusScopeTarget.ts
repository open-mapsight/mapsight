import {type RefObject, useLayoutEffect, useRef, useState} from "react";

type Options = {
	scopeRef: RefObject<HTMLElement | null>;
	initialFocusRef?: RefObject<HTMLElement | null>;
	/**
	 * Move the initial focus after the first paint. Focusing lays out the page,
	 * which would hold up the first frame of an opening animation.
	 */
	focusAfterPaint?: boolean;
	restoreFocusRef?: RefObject<HTMLElement | null>;
	/** Used only if scope restoration leaves focus on the body or an inert opener. */
	fallbackFocus?: () => void;
};

function outermostContainer(node: HTMLElement | null): HTMLElement | null {
	let current = node;
	while (
		current?.parentElement &&
		current.parentElement !== document.body &&
		current.parentElement !== document.documentElement
	) {
		current = current.parentElement;
	}
	return current;
}

/**
 * FocusScope owns opener restoration. Add explicit target refs and a parent-scope
 * fallback for cases where focus falls back to the body or an inert element.
 */
export default function useFocusScopeTarget(props: Options) {
	const [options] = useState(() => ({
		...props,
		opener: typeof document === "undefined" ? null : document.activeElement,
	}));
	const restoreFrame = useRef<number | null>(null);
	useLayoutEffect(() => {
		if (restoreFrame.current !== null) {
			cancelAnimationFrame(restoreFrame.current);
		}
		const scope = options.scopeRef.current;
		const focusInitial = () =>
			options.initialFocusRef?.current?.focus({preventScroll: true});
		let focusFrame = 0;
		// If the scope replaces the one that had focus, focus is lost by now.
		if (options.focusAfterPaint && options.opener?.isConnected) {
			focusFrame = requestAnimationFrame(() => {
				focusFrame = requestAnimationFrame(() => {
					if (!scope?.contains(document.activeElement)) {
						focusInitial();
					}
				});
			});
		} else {
			focusInitial();
		}
		const rootContainer = outermostContainer(scope);
		return () => {
			cancelAnimationFrame(focusFrame);
			if (!options.restoreFocusRef && !options.fallbackFocus) {
				return;
			}
			const active = document.activeElement;
			if (active !== document.body && !scope?.contains(active)) {
				return;
			}
			restoreFrame.current = requestAnimationFrame(() => {
				const active = document.activeElement;
				if (active !== document.body && !active?.closest("[inert]")) {
					return;
				}
				const target = options.restoreFocusRef?.current;
				if (target?.isConnected && !target.closest("[inert]")) {
					target.focus({preventScroll: true});
					const afterTarget = document.activeElement;
					if (
						afterTarget !== document.body &&
						!afterTarget?.closest("[inert]")
					) {
						return;
					}
				}
				const opener = options.opener;
				if (
					opener instanceof HTMLElement &&
					opener !== document.body &&
					opener.isConnected &&
					!opener.closest("[inert]")
				) {
					opener.focus({preventScroll: true});
					const afterOpener = document.activeElement;
					if (
						afterOpener !== document.body &&
						!afterOpener?.closest("[inert]")
					) {
						return;
					}
				}
				if (rootContainer && !rootContainer.isConnected) {
					return;
				}
				options.fallbackFocus?.();
			});
		};
	}, [options]);
}
