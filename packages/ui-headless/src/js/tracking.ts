import type {Middleware} from "@reduxjs/toolkit";

/** Action type of {@link track}. No reducer handles it. */
export const TRACK = "MAPSIGHT_TRACK";

/**
 * Something a user did that a host may want to record in its analytics.
 * Mapsight never sends these anywhere itself: a host receives them through a
 * `tracking` handler and forwards them to the analytics tool it uses.
 */
export type MapsightTrackingEvent = {
	type: "search";
	/** `list`: the feature list text filter. `map`: the place/address search. */
	source: "list" | "map";
	query: string;
};

export type MapsightTrackingHandler = (event: MapsightTrackingEvent) => void;

export type TrackAction = {type: typeof TRACK; event: MapsightTrackingEvent};

/** Report a tracking event. Dispatch it where the user action happens. */
export function track(event: MapsightTrackingEvent): TrackAction {
	return {type: TRACK, event};
}

export function isTrackAction(action: unknown): action is TrackAction {
	return (
		typeof action === "object" &&
		action !== null &&
		(action as {type?: unknown}).type === TRACK
	);
}

/**
 * Redux middleware that passes every {@link track} event to `handler`.
 * The action continues down the chain, so devtools and other middleware still
 * see it. A throwing handler is logged and never breaks the dispatch.
 */
export function createTrackingMiddleware(
	handler: MapsightTrackingHandler,
): Middleware {
	return () => (next) => (action) => {
		if (isTrackAction(action)) {
			try {
				handler(action.event);
			} catch (error) {
				console.error("Mapsight tracking handler failed:", error);
			}
		}
		return next(action);
	};
}
