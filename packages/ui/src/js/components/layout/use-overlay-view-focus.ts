import type {RefObject} from "react";
import {useEffect, useLayoutEffect, useRef} from "react";

import {isNestedPlatformModalOpen} from "../../helpers/nested-platform-modal";
import useInertOutside from "../../hooks/useInertOutside";

const ROW_ATTRIBUTE = "data-ms3-list-nav";
const FOCUSABLE_SELECTOR = `[${ROW_ATTRIBUTE}], button, a[href], input, select, textarea, [tabindex]`;

const useIsomorphicLayoutEffect =
	typeof document === "undefined" ? useEffect : useLayoutEffect;

type Opener = {element: HTMLElement; featureId: string | null};

function canTakeFocus(element: Element | null): element is HTMLElement {
	return (
		element instanceof HTMLElement &&
		element.isConnected &&
		element !== document.body &&
		!element.closest("[inert]") &&
		// CSS hides controls of the other view. jsdom has no `checkVisibility`.
		(typeof element.checkVisibility !== "function" ||
			element.checkVisibility())
	);
}

function describeOpener(element: Element | null): Opener | null {
	return element instanceof HTMLElement && element !== document.body
		? {element, featureId: element.getAttribute(ROW_ATTRIBUTE)}
		: null;
}

/**
 * The element that opened the overlay view, or what replaces it: the list is
 * unmounted meanwhile, so its rows are new elements afterwards.
 */
function findReturnTarget(wrapper: HTMLElement | null, opener: Opener | null) {
	if (opener && canTakeFocus(opener.element)) {
		return opener.element;
	}
	// Without a list row to return to, only replace focus that got lost, for
	// example with a control that this view hides.
	const isListRow = opener !== null && opener.featureId !== null;
	if (!isListRow && canTakeFocus(document.activeElement)) {
		return null;
	}
	const rows = [
		...(wrapper?.querySelectorAll<HTMLElement>(
			`[${ROW_ATTRIBUTE}]:not(:disabled)`,
		) ?? []),
	].filter(canTakeFocus);
	return (
		rows.find(
			(row) =>
				Boolean(opener?.featureId) &&
				row.getAttribute(ROW_ATTRIBUTE) === opener?.featureId,
		) ??
		rows.find((row) => row.tabIndex === 0) ??
		rows[0]
	);
}

/**
 * Focus of the map-only and fullscreen views, which act as a modal dialog:
 * moves focus into the wrapper, makes the host page inert, and returns focus
 * to the control or list row that opened the view.
 */
export default function useOverlayViewFocus(
	wrapperRef: RefObject<HTMLElement | null>,
	isOverlayView: boolean,
) {
	const lastUsedRef = useRef<Opener | null>(null);
	const openerRef = useRef<Opener | null>(null);

	// The opener may be gone or have lost focus to the details before the first
	// effect of the overlay view runs, so follow focus while the view is closed.
	// Safari does not focus a clicked button, hence `click`. A layout effect stops
	// listening before the details can take focus.
	useIsomorphicLayoutEffect(() => {
		const wrapper = wrapperRef.current;
		if (isOverlayView || !wrapper) {
			return;
		}
		const remember = (event: Event) => {
			if (event.target instanceof Element) {
				lastUsedRef.current = describeOpener(
					event.target.closest(FOCUSABLE_SELECTOR),
				);
			}
		};
		wrapper.addEventListener("focusin", remember);
		wrapper.addEventListener("click", remember, true);
		return () => {
			wrapper.removeEventListener("focusin", remember);
			wrapper.removeEventListener("click", remember, true);
		};
	}, [isOverlayView, wrapperRef]);

	// Capture an opener on the host page before useInertOutside marks the page
	// inert, which can blur it.
	useEffect(() => {
		if (!isOverlayView) {
			return;
		}
		const active = document.activeElement;
		openerRef.current = wrapperRef.current?.contains(active)
			? (lastUsedRef.current ?? describeOpener(active))
			: (describeOpener(active) ?? lastUsedRef.current);
		lastUsedRef.current = null;
	}, [isOverlayView, wrapperRef]);

	useInertOutside(wrapperRef, isOverlayView);

	// Declared after useInertOutside so cleanup runs after the host page is no
	// longer inert.
	useEffect(() => {
		if (!isOverlayView) {
			return;
		}

		const wrapper = wrapperRef.current;
		if (wrapper && !isNestedPlatformModalOpen(wrapper)) {
			const active = document.activeElement;
			if (!wrapper.contains(active) || !canTakeFocus(active)) {
				wrapper.focus({preventScroll: true});
			}
		}

		return () => {
			const opener = openerRef.current;
			openerRef.current = null;
			if (!isNestedPlatformModalOpen(wrapper)) {
				findReturnTarget(wrapper, opener)?.focus({preventScroll: true});
			}
		};
	}, [isOverlayView, wrapperRef]);
}
