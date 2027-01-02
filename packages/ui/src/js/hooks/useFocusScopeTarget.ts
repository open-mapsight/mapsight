import {type RefObject, useLayoutEffect, useRef, useState} from "react";

import isFocusLost from "../helpers/is-focus-lost";

type Options = {
	scopeRef: RefObject<HTMLElement | null>;
	initialFocusRef?: RefObject<HTMLElement | null>;
	/**
	 * Move the initial focus after the first paint. Focusing lays out the page,
	 * which would hold up the first frame of an opening animation.
	 */
	focusAfterPaint?: boolean;
	/**
	 * Move the initial focus only if it got lost: with the scope that this one
	 * replaces, or with an opener that is hidden or disabled by now. Use it with
	 * `focusAfterPaint`.
	 */
	focusOnlyIfLost?: boolean;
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
		const isLost = !options.opener?.isConnected;
		if (options.focusAfterPaint && !isLost) {
			focusFrame = requestAnimationFrame(() => {
				focusFrame = requestAnimationFrame(() => {
					if (
						options.focusOnlyIfLost
							? options.opener !== document.body && isFocusLost()
							: !scope?.contains(document.activeElement)
					) {
						focusInitial();
					}
				});
			});
		} else if (!options.focusOnlyIfLost || isLost) {
			focusInitial();
		}
		// Nothing is left to focus if the host has removed the whole app.
		const rootContainer =
			scope?.closest(".ms3-wrapper") ?? outermostContainer(scope);
		return () => {
			cancelAnimationFrame(focusFrame);
			if (!options.restoreFocusRef && !options.fallbackFocus) {
				return;
			}
			const active = document.activeElement;
			if (active !== document.body && !scope?.contains(active)) {
				return;
			}
			// Nothing had the focus, so nothing lost it. This is common in Safari,
			// where a clicked button does not get the focus.
			if (
				options.focusOnlyIfLost &&
				active === document.body &&
				options.opener === document.body
			) {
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
