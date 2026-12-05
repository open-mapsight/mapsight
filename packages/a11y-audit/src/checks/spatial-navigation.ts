import type {ElementInfo} from "../types.ts";
import {type CheckContext, reportRule, settle} from "./context.ts";

/**
 * Hook points of a spatial map explorer such as the "Explore by direction"
 * control of @mapsight/ui. The audit finds the control with
 * `config.map.spatialNavigation` and reads these attributes from it.
 */
export const SPATIAL_NAVIGATION_ATTRIBUTES = {
	/** On the control root: number of features it can currently reach. */
	visible: "data-ms3-spatial-nav-visible",
	/** On the control root: id of the current feature, empty before the first move. */
	current: "data-ms3-spatial-nav-current",
} as const;

/** Keys tried in turn until one of them moves to another feature. */
const MOVE_KEYS = ["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp"] as const;

interface ExplorerState {
	current: string;
	/** Raw text of the control's live region; null without one. */
	live: string | null;
	focusInside: boolean;
	focus: ElementInfo | null;
}

async function readState(
	context: CheckContext,
	mark: string,
): Promise<ExplorerState | null> {
	return context.page.evaluate(
		({mark, currentAttribute}) => {
			const api = window.__mapsightA11y!;
			const control = api.byMark(mark);
			if (!control) {
				return null;
			}
			const live = control.querySelector(
				'[aria-live]:not([aria-live="off"]),[role="status"],[role="alert"]',
			);
			const active = api.deepActiveElement();
			return {
				current: control.getAttribute(currentAttribute) ?? "",
				// Raw text: a repeated message may differ only in whitespace.
				live: live ? (live.textContent ?? "") : null,
				focusInside: Boolean(active && control.contains(active)),
				focus: active ? api.describe(active) : null,
			};
		},
		{mark, currentAttribute: SPATIAL_NAVIGATION_ATTRIBUTES.current},
	);
}

async function press(context: CheckContext, mark: string, key: string) {
	await context.page.keyboard.press(key);
	await settle(context.page, 250);
	return readState(context, mark);
}

function focusName(state: ExplorerState) {
	return state.focus ? `\`${state.focus.selector}\`` : "the page body";
}

/**
 * A spatial explorer lets keyboard and screen reader users reach map
 * features by direction (2.1.1). Moves must keep focus in the control (2.4.3)
 * and be announced politely (4.1.3), and closing the details of a feature
 * must return focus to the control (2.4.3).
 *
 * Runs only when the integration contains a control matching
 * `config.map.spatialNavigation`; it changes the feature selection, so the
 * runner calls it after the read-only checks.
 */
export async function spatialNavigationChecks(
	context: CheckContext,
): Promise<void> {
	const selector = context.config.map.spatialNavigation;
	if (!selector) {
		return;
	}
	const found = await context.page.evaluate(
		({selector, visibleAttribute}) => {
			const api = window.__mapsightA11y!;
			const root = api.root();
			const control = root?.matches(selector)
				? root
				: root?.querySelector(selector);
			if (!control || !api.isVisible(control)) {
				return null;
			}
			const start = [
				...control.querySelectorAll<HTMLElement>(
					"button, a[href], input, select, [tabindex]",
				),
			].find(
				(element) => element.tabIndex >= 0 && api.isVisible(element),
			);
			const live = control.querySelector(
				'[aria-live]:not([aria-live="off"]),[role="status"],[role="alert"]',
			);
			return {
				info: api.describe(control),
				mark: api.mark(control),
				startMark: start ? api.mark(start) : null,
				visible: Number(control.getAttribute(visibleAttribute)),
				politeness: live
					? (live.getAttribute("aria-live") ??
						(live.getAttribute("role") === "alert"
							? "assertive"
							: "polite"))
					: null,
			};
		},
		{selector, visibleAttribute: SPATIAL_NAVIGATION_ATTRIBUTES.visible},
	);
	if (!found) {
		return;
	}

	if (found.politeness !== "polite") {
		reportRule(
			context,
			"map/spatial-nav-announcement",
			found.info,
			found.politeness
				? `The explorer announces moves in an \`aria-live="${found.politeness}"\` region, which interrupts other speech.`
				: "The explorer has no live region, so moves are not announced.",
		);
	}
	if (!found.startMark) {
		context.note(
			"spatial navigation: the explorer has no element in the tab order; moves not judged",
		);
		return;
	}
	if (!(found.visible > 0)) {
		context.note(
			"spatial navigation: no reachable features in the current view; moves not judged",
			false,
		);
		return;
	}

	await context.page.evaluate((mark) => {
		(window.__mapsightA11y!.byMark(mark) as HTMLElement | null)?.focus();
	}, found.startMark);
	await settle(context.page, 200);
	const initial = await readState(context, found.mark);
	if (!initial) {
		return;
	}

	const silent: string[] = [];
	const focusLost: string[] = [];
	const judge = (
		key: string,
		before: ExplorerState,
		after: ExplorerState,
	) => {
		if (
			found.politeness &&
			(after.live === before.live || !after.live?.trim())
		) {
			silent.push(key);
		}
		if (!after.focusInside) {
			focusLost.push(`${key} (focus on ${focusName(after)})`);
		}
	};

	// Home starts at the feature nearest to the map centre.
	let state: ExplorerState =
		(await press(context, found.mark, "Home")) ?? initial;
	judge("Home", initial, state);
	let moved = false;
	if (!state.current) {
		reportRule(
			context,
			"map/spatial-nav-move",
			found.info,
			`Home did not choose a feature although ${found.visible} are reachable.`,
		);
	} else if (state.focusInside) {
		for (const key of MOVE_KEYS) {
			const before: ExplorerState = state;
			state = (await press(context, found.mark, key)) ?? before;
			judge(key, before, state);
			if (!state.focusInside) {
				break;
			}
			if (state.current && state.current !== before.current) {
				moved = true;
				break;
			}
		}
		if (!moved && state.focusInside && found.visible > 1) {
			reportRule(
				context,
				"map/spatial-nav-move",
				found.info,
				`None of ${MOVE_KEYS.join(", ")} moved away from "${state.current}" although ${found.visible} features are reachable. Correct only if they all share one location.`,
				{status: "needs-review"},
			);
		}
	}
	if (silent.length) {
		reportRule(
			context,
			"map/spatial-nav-announcement",
			found.info,
			`The explorer's live region did not change after ${silent.join(", ")}.`,
		);
	}
	if (focusLost.length) {
		reportRule(
			context,
			"map/spatial-nav-focus",
			found.info,
			`Focus left the explorer after ${focusLost.join(", ")}.`,
		);
		return;
	}
	if (!state.current) {
		return;
	}

	// Enter opens the details; Escape must bring focus back.
	const opened: ExplorerState =
		(await press(context, found.mark, "Enter")) ?? state;
	if (opened.focusInside) {
		context.note(
			"spatial navigation: Enter kept focus in the explorer; details focus return not judged",
			false,
		);
		return;
	}
	await settle(context.page, 400);
	const closed = await press(context, found.mark, "Escape");
	if (closed && !closed.focusInside) {
		reportRule(
			context,
			"map/spatial-nav-focus-return",
			found.info,
			`Enter moved focus to ${focusName(opened)}; after Escape it stayed on ${focusName(closed)} instead of returning to the explorer.`,
		);
	}
}
