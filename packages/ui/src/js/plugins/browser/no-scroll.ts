import type {State} from "@mapsight/core/types";

import {getAndObserveState} from "@mapsight/lib-redux/observe-state";

import {VIEW_FULLSCREEN, VIEW_MAP_ONLY} from "../../config/constants/app";
import type {RootStateSlice} from "../../store/selectors";
import {viewSelector} from "../../store/selectors";
import type {PluginInstance} from "../../types";

// A replacement app can lock the page before the old wrapper has finished unmounting.
const locksByClass = new Map<string, number>();

function onTouchMoveNoScroll(e: TouchEvent) {
	e.preventDefault();
}

/**
 * create a no-scroll-handler
 *
 * @param selector redux store selector to test if scroll should be inhibited
 * @param [noScrollCssClass] class to set, default = 'ms3--map-no-scroll'
 * @returns function to update no-scroll state.
 */
export function createNoScrollHandler<TState = State>(
	selector: (state: TState) => boolean,
	noScrollCssClass = "ms3--map-no-scroll",
) {
	let locked = false;
	return (state: TState, forceAllow: boolean) => {
		const shouldLock = !forceAllow && selector(state);
		if (locked === shouldLock) {
			return locked;
		}
		locked = shouldLock;
		const count = locksByClass.get(noScrollCssClass) ?? 0;
		if (locked) {
			locksByClass.set(noScrollCssClass, count + 1);
			document.documentElement.classList.add(noScrollCssClass);
			document.addEventListener("touchmove", onTouchMoveNoScroll, {
				passive: false,
			});
		} else if (count > 1) {
			locksByClass.set(noScrollCssClass, count - 1);
		} else {
			locksByClass.delete(noScrollCssClass);
			document.documentElement.classList.remove(noScrollCssClass);
			if (!locksByClass.size) {
				document.removeEventListener("touchmove", onTouchMoveNoScroll);
			}
		}
		return locked;
	};
}

function isEnlarged(state: State) {
	const view = viewSelector(state as RootStateSlice);
	return view === VIEW_MAP_ONLY || view === VIEW_FULLSCREEN;
}

export const defaultNoScrollHandler = createNoScrollHandler(isEnlarged);
export const defaultNoScrollObserveSelector = viewSelector;

/**
 * This plugin will observe the state for changes to the view (default) and will call the defined handler.
 * By default, this will disable scrolling the document and add a class to the document element
 * when the view is in either "mapOnly" or "fullscreen" view.
 *
 * @param [options] options
 * @param [options.noScrollHandler] handler to call (will be passed the current state)
 * @param [options.noScrollObserveSelector] selector to observe state with
 * @returns {import('../../types').PluginInstance} plugin instance
 */
export default function createPlugin(
	options: {
		noScrollCssClass?: string;
		noScrollObserveSelector?: (state: RootStateSlice & State) => unknown;
		noScrollHandler?: (
			state: RootStateSlice & State,
			forceAllow: boolean,
		) => void;
	} = {},
): PluginInstance {
	const {noScrollObserveSelector = defaultNoScrollObserveSelector} = options;

	if (typeof window === "undefined") {
		console.info(
			"This plugin might not work as intended, if not run in the browser!",
		);
	}

	return {
		afterCreate: function noScrollPlugin(context) {
			const {store} = context;

			if (store) {
				const noScrollHandler =
					options.noScrollHandler ??
					createNoScrollHandler(isEnlarged, options.noScrollCssClass);
				getAndObserveState<RootStateSlice>(
					store,
					noScrollObserveSelector,
					(_old, _new, state) => noScrollHandler(state, false),
				);
			}
		},
	};
}
