import type {ReactNode, RefObject} from "react";
import {useLayoutEffect, useRef} from "react";
import {FocusScope, useFocusManager} from "react-aria";

import {isNestedPlatformModalOpen} from "../helpers/nested-platform-modal";

export type OverlayFocusContainmentProps = {
	active?: boolean;
	autoFocus?: boolean;
	restoreFocus?: boolean;
	containerRef: RefObject<HTMLElement | null>;
	children: ReactNode;
};

/**
 * Active containment hosts, used so an outer `OverlayFocusContainment` (e.g.
 * fullscreen `AppWrapper`) yields `Tab` handling to an inner active
 * `OverlayFocusContainment` (e.g. an open filter or layer-switcher panel).
 */
const activeContainmentContainers = new Set<HTMLElement>();

function hasInnerActiveContainment(
	container: HTMLElement,
	activeElement: Element,
): boolean {
	for (const other of activeContainmentContainers) {
		if (
			other !== container &&
			other.isConnected &&
			container.contains(other) &&
			other.contains(activeElement)
		) {
			return true;
		}
	}
	return false;
}

function hasLiveScopeSentinels(container: HTMLElement): boolean {
	return Boolean(
		container.parentElement &&
		container.previousElementSibling &&
		container.nextElementSibling,
	);
}

type PendingRestore = {
	cancel: () => void;
};

function RestoreFocusCapture({
	active,
	restoreFocus,
	containerRef,
	restoreTargetRef,
}: {
	active: boolean;
	restoreFocus: boolean;
	containerRef: RefObject<HTMLElement | null>;
	restoreTargetRef: RefObject<HTMLElement | null>;
}) {
	useLayoutEffect(() => {
		if (!restoreFocus) {
			restoreTargetRef.current = null;
			return;
		}
		if (!active || restoreTargetRef.current !== null) {
			return;
		}
		const current = document.activeElement;
		const container = containerRef.current;
		restoreTargetRef.current =
			current instanceof HTMLElement &&
			current !== document.body &&
			current !== document.documentElement &&
			(!container || !container.contains(current))
				? current
				: null;
	}, [active, containerRef, restoreFocus, restoreTargetRef]);

	return null;
}

function OverlayFocusContainmentEffect({
	active,
	restoreFocus,
	containerRef,
	restoreTargetRef,
	pendingRestoreRef,
}: {
	active: boolean;
	restoreFocus: boolean;
	containerRef: RefObject<HTMLElement | null>;
	restoreTargetRef: RefObject<HTMLElement | null>;
	pendingRestoreRef: RefObject<PendingRestore | null>;
}) {
	const focusManager = useFocusManager();
	const lastFocusedRef = useRef<HTMLElement | null>(null);

	useLayoutEffect(() => {
		if (!active) {
			lastFocusedRef.current = null;
			return;
		}

		// Cancel any deferred restore scheduled by a synchronous React StrictMode
		// cleanup replay so initial focus inside the overlay is preserved and the
		// original opener target remains intact for the real close/unmount.
		pendingRestoreRef.current?.cancel();
		pendingRestoreRef.current = null;

		const container = containerRef.current;
		if (!container || !container.isConnected) {
			return;
		}

		activeContainmentContainers.add(container);

		const currentActive = document.activeElement;
		lastFocusedRef.current =
			currentActive instanceof HTMLElement &&
			container.contains(currentActive)
				? currentActive
				: null;

		let isRestoring = false;

		const isAllowedExternalTarget = (target: Element) => {
			if (container.contains(target)) {
				return true;
			}
			if (isNestedPlatformModalOpen(container)) {
				return true;
			}
			return Boolean(
				target.closest(
					"[data-ms3-portal], [data-react-aria-top-layer]",
				),
			);
		};

		const onFocusIn = (event: FocusEvent) => {
			if (isRestoring) {
				return;
			}
			if (!container.isConnected || containerRef.current !== container) {
				return;
			}
			const target = event.target;
			if (!(target instanceof Element)) {
				return;
			}
			if (container.contains(target)) {
				if (target instanceof HTMLElement) {
					lastFocusedRef.current = target;
				}
				return;
			}
			if (isAllowedExternalTarget(target)) {
				return;
			}

			isRestoring = true;
			try {
				const restore = lastFocusedRef.current;
				if (
					restore &&
					restore.isConnected &&
					container.contains(restore) &&
					!restore.closest("[inert]")
				) {
					restore.focus({preventScroll: true});
				} else if (
					!hasLiveScopeSentinels(container) ||
					!focusManager?.focusFirst({tabbable: true})
				) {
					container.focus({preventScroll: true});
				}
			} finally {
				isRestoring = false;
			}
		};

		// Listen in window bubble phase so:
		// 1. Nested React Aria `<FocusScope contain>` handlers on `document` run
		//    first and set `event.defaultPrevented`, causing us to yield.
		// 2. Non-containing nested `<FocusScope>` wrappers do not preventDefault,
		//    so Tab still wraps cleanly within this overlay.
		// 3. Inline `<dialog open>` and nested platform modals yield cleanly
		//    because React Aria's capture-phase `restoreFocus` Tab listener is
		//    not mounted on our `<FocusScope>`.
		const onKeyDown = (event: KeyboardEvent) => {
			if (!container.isConnected || containerRef.current !== container) {
				return;
			}
			if (
				event.key !== "Tab" ||
				event.altKey ||
				event.ctrlKey ||
				event.metaKey ||
				event.isComposing ||
				event.defaultPrevented
			) {
				return;
			}
			if (isNestedPlatformModalOpen(container)) {
				return;
			}
			const activeElement = document.activeElement;
			if (
				!(activeElement instanceof HTMLElement) ||
				!container.contains(activeElement)
			) {
				return;
			}
			if (hasInnerActiveContainment(container, activeElement)) {
				return;
			}

			event.preventDefault();
			if (!hasLiveScopeSentinels(container)) {
				return;
			}
			const next = event.shiftKey
				? focusManager?.focusPrevious({tabbable: true, wrap: true})
				: focusManager?.focusNext({tabbable: true, wrap: true});
			if (next instanceof HTMLInputElement) {
				next.select();
			}
		};

		document.addEventListener("focusin", onFocusIn);
		window.addEventListener("keydown", onKeyDown, false);
		return () => {
			activeContainmentContainers.delete(container);
			document.removeEventListener("focusin", onFocusIn);
			window.removeEventListener("keydown", onKeyDown, false);

			const restoreTarget = restoreTargetRef.current;
			if (!restoreFocus || !restoreTarget) {
				return;
			}

			const activeAtCleanup = document.activeElement;
			const wasInsideOrBody =
				!activeAtCleanup ||
				activeAtCleanup === document.body ||
				activeAtCleanup === document.documentElement ||
				container.contains(activeAtCleanup);

			let cancelled = false;
			const pending: PendingRestore = {
				cancel: () => {
					cancelled = true;
				},
			};
			pendingRestoreRef.current = pending;

			queueMicrotask(() => {
				if (cancelled) {
					return;
				}
				if (pendingRestoreRef.current === pending) {
					pendingRestoreRef.current = null;
				}
				restoreTargetRef.current = null;

				const activeNow = document.activeElement;
				const stillEligible =
					wasInsideOrBody &&
					(!activeNow ||
						activeNow === document.body ||
						activeNow === document.documentElement ||
						!activeNow.isConnected ||
						container.contains(activeNow));
				if (
					stillEligible &&
					restoreTarget.isConnected &&
					!restoreTarget.closest("[inert]")
				) {
					restoreTarget.focus({preventScroll: true});
				}
			});
		};
	}, [
		active,
		containerRef,
		focusManager,
		pendingRestoreRef,
		restoreFocus,
		restoreTargetRef,
	]);

	return null;
}

/**
 * Contains Tab and focus within an overlay using React Aria's FocusScope
 * manager while checking live platform-modal presence synchronously.
 * Opener focus restoration is deferred via a cancellable microtask in
 * `useLayoutEffect` cleanup (instead of passing `restoreFocus` to React Aria's
 * `<FocusScope>`) so React StrictMode effect replays cancel restoration without
 * stealing autofocus, and React Aria never registers its capture-phase `Tab`
 * listener (which otherwise hijacks boundary Tab inside inline `<dialog>`s).
 */
export default function OverlayFocusContainment({
	active = true,
	autoFocus = false,
	restoreFocus = false,
	containerRef,
	children,
}: OverlayFocusContainmentProps) {
	const restoreTargetRef = useRef<HTMLElement | null>(null);
	const pendingRestoreRef = useRef<PendingRestore | null>(null);

	return (
		// eslint-disable-next-line jsx-a11y/no-autofocus -- Forwarded to React Aria FocusScope to move initial focus into the open dialog.
		<FocusScope autoFocus={autoFocus}>
			{/* Runs before child effects and parent FocusScope autoFocus so document.activeElement is still the opener. */}
			<RestoreFocusCapture
				active={active}
				restoreFocus={restoreFocus}
				containerRef={containerRef}
				restoreTargetRef={restoreTargetRef}
			/>
			{children}
			{/* Must follow children so host refs in children attach before useLayoutEffect runs. */}
			<OverlayFocusContainmentEffect
				active={active}
				restoreFocus={restoreFocus}
				containerRef={containerRef}
				restoreTargetRef={restoreTargetRef}
				pendingRestoreRef={pendingRestoreRef}
			/>
		</FocusScope>
	);
}
