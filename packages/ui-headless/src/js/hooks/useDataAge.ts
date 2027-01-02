import {useState, useSyncExternalStore} from "react";
import {shallowEqual, useSelector} from "react-redux";

import {isPageHidden} from "@mapsight/core/lib/feature-sources/page-visibility";
import type {State} from "@mapsight/core/types";

import {MAP} from "../config/constants/controllers";
import {dataAgeSelector} from "../selectors/data-age";

const TICK_MS = 5000;

/**
 * Time for the question whether data is out of date, updated every 5 seconds.
 *
 * After a pause (hidden page, sleeping device) the time stays old for one more
 * tick. A source that refreshes now gets the chance to do so first. Otherwise
 * its data would be out of date for a moment after every return to the page.
 */
function createClock() {
	let now: number | null = null;
	let tickedAt: number;
	const listeners = new Set<() => void>();
	let interval: ReturnType<typeof setInterval> | undefined;

	const tick = () => {
		if (isPageHidden()) {
			return;
		}
		const time = Date.now();
		const wasPaused = time - tickedAt > 2 * TICK_MS;
		tickedAt = time;
		if (!wasPaused) {
			now = time;
			listeners.forEach((listener) => listener());
		}
	};

	return {
		getTime: () => now,
		subscribe: (listener: () => void) => {
			if (listeners.size === 0) {
				tickedAt = Date.now();
				interval = setInterval(tick, TICK_MS);
			}
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
				if (listeners.size === 0) {
					clearInterval(interval);
				}
			};
		},
	};
}

const subscribeToNothing = () => () => undefined;

export type UseDataAgeResult = {
	/** When the oldest data on the map was loaded, in milliseconds. */
	loadedAt: number;
	/** The data of at least one source is older than its `staleAfter`. */
	isStale: boolean;
	/** `loadedAt` is on the current day in the time zone of the visitor. */
	isToday: boolean;
};

/**
 * Age of the data that the visible layers show, from their feature sources with
 * `staleAfter`. The time is that of loading. When the data was measured or
 * edited is not known.
 *
 * `null` if no visible layer uses such a source, or none has been loaded yet,
 * and while rendering on a server, which does not know the time zone.
 *
 * `isStale` becomes `true` up to 5 seconds late, and only while the page is
 * visible. The component renders again only when a value has changed.
 *
 * @param mapControllerName Map controller name. @default `"map"`
 */
function useDataAge(mapControllerName: string = MAP): UseDataAgeResult | null {
	const age = useSelector(
		(state: State) => dataAgeSelector(state, mapControllerName),
		shallowEqual,
	);
	const [clock] = useState(createClock);
	// Most maps have no such source, and need no timer.
	const subscribe = age === null ? subscribeToNothing : clock.subscribe;

	const isStale = useSyncExternalStore(
		subscribe,
		() => age !== null && (clock.getTime() ?? 0) >= age.staleAt,
		() => false,
	);
	const isToday = useSyncExternalStore(
		subscribe,
		() =>
			age !== null &&
			new Date(age.loadedAt).toDateString() === new Date().toDateString(),
		() => null,
	);

	return age === null || isToday === null
		? null
		: {loadedAt: age.loadedAt, isStale, isToday};
}

export default useDataAge;
