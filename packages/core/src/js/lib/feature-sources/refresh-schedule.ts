import type {Middleware} from "@reduxjs/toolkit";

import {isPageHidden} from "@/lib/feature-sources/page-visibility";
import {getRetryDelay} from "@/lib/feature-sources/retry-delay";
import type {
	FeatureSourceState,
	FeatureSourcesState,
} from "@/lib/feature-sources/types";

export const SUSPEND_FEATURE_SOURCE_REFRESH =
	"MAPSIGHT_SUSPEND_FEATURE_SOURCE_REFRESH";
export const RESUME_FEATURE_SOURCE_REFRESH =
	"MAPSIGHT_RESUME_FEATURE_SOURCE_REFRESH";

/**
 * How long a refresh waits for a response before it sends a new request, which
 * discards the old one. Without a limit, one hanging request would end the
 * refreshing of its source.
 */
const RESPONSE_LIMIT_MS = 60_000;

/** A request that did not get what it asked the server for. */
export type FailedRequest = {
	/** Wait that the server asked for with `Retry-After`. */
	retryAfterMs?: number;
};

type RefreshPlan = {
	controllerName: string;
	sourceId: string;
	/** The source as it was when the request started. */
	source: FeatureSourceState;
	interval: number;
	/** Settles with the request, with a value if it failed at the server. */
	request: Promise<FailedRequest | undefined>;
	refresh: () => void;
};

type Entry = Omit<RefreshPlan, "request"> & {
	startedAt: number;
	/** When to refresh. Empty while nothing is planned until the next load. */
	dueAt?: number;
	isSettled: boolean;
	/** The interval has passed, but the response is still missing. */
	isWaiting: boolean;
	/** The request asked for the URL that the source has now. */
	isCurrentRequest: boolean;
	/** Failed requests since the last success. */
	failures: number;
	timeout?: ReturnType<typeof setTimeout>;
};

/**
 * The refresh timers of one store, at most one for each source.
 *
 * Two things stop a timer, independently of each other: `suspend()`, and a
 * hidden page for sources with `pauseWhenHidden`. A timer runs only if neither
 * applies. A stopped timer keeps its due time, so when it starts again, a
 * refresh that is due in the meantime follows at once.
 */
class RefreshSchedule {
	readonly #entries = new Map<string, Entry>();
	#isSuspended = false;
	#isWatchingPage = false;

	get size() {
		return this.#entries.size;
	}

	/**
	 * Calls `refresh` once, `interval` milliseconds from now. If the request
	 * takes longer than that, the call follows as soon as it has settled. If the
	 * request fails, the call follows later, see `getRetryDelay()`.
	 */
	add({request, ...plan}: RefreshPlan) {
		const key = `${plan.controllerName}\0${plan.sourceId}`;
		const previous = this.#entries.get(key);
		clearTimeout(previous?.timeout);

		const now = Date.now();
		const entry: Entry = {
			...plan,
			startedAt: now,
			dueAt: now + plan.interval,
			isSettled: false,
			isWaiting: false,
			isCurrentRequest: true,
			failures: previous?.failures ?? 0,
		};
		this.#entries.set(key, entry);
		this.#start(entry);

		void request.then((failure) => {
			if (this.#entries.get(key) === entry) {
				this.#handleSettled(entry, failure);
			}
		});
	}

	suspend() {
		this.#isSuspended = true;
		this.#startAll();
	}

	resume() {
		if (this.#isSuspended) {
			this.#isSuspended = false;
			this.#startAll();
		}
	}

	/** Follows changes of the sources: removed, other URL, other settings. */
	update(state: Record<string, unknown>) {
		for (const [key, entry] of this.#entries) {
			const sources = state[entry.controllerName] as
				FeatureSourcesState | undefined;
			const source = sources?.[entry.sourceId];
			if (source === entry.source) {
				continue;
			}
			if (!source) {
				clearTimeout(entry.timeout);
				this.#entries.delete(key);
				this.#watchPage();
				continue;
			}

			const previous = entry.source;
			entry.source = source;
			if (source.type !== previous.type || source.url !== previous.url) {
				// What the old address answered says nothing about the new one.
				entry.isCurrentRequest = false;
				if (entry.failures > 0 && entry.dueAt !== undefined) {
					entry.dueAt = entry.startedAt + entry.interval;
				}
				entry.failures = 0;
				this.#start(entry);
			} else if (source.pauseWhenHidden !== previous.pauseWhenHidden) {
				this.#start(entry);
			}
		}
	}

	#handleSettled(entry: Entry, failure: FailedRequest | undefined) {
		entry.isSettled = true;
		if (failure && entry.isCurrentRequest) {
			entry.failures++;
			entry.isWaiting = false;
			entry.dueAt =
				Date.now() +
				getRetryDelay(
					entry.interval,
					entry.failures,
					failure.retryAfterMs,
				);
			this.#start(entry);
			return;
		}
		if (!failure) {
			entry.failures = 0;
		}
		if (entry.isWaiting) {
			entry.dueAt = Date.now();
			this.#start(entry);
		}
	}

	#handleDue(entry: Entry) {
		const limitAt = entry.startedAt + RESPONSE_LIMIT_MS;
		if (!entry.isSettled && !entry.isWaiting && Date.now() < limitAt) {
			entry.isWaiting = true;
			entry.dueAt = limitAt;
			this.#start(entry);
			return;
		}
		entry.dueAt = undefined;
		entry.refresh();
	}

	/** Starts the timer of an entry again, or stops it while it has to rest. */
	#start(entry: Entry) {
		clearTimeout(entry.timeout);
		if (
			entry.dueAt !== undefined &&
			!this.#isSuspended &&
			!(entry.source.pauseWhenHidden && isPageHidden())
		) {
			entry.timeout = setTimeout(
				() => this.#handleDue(entry),
				Math.max(0, entry.dueAt - Date.now()),
			);
		}
		this.#watchPage();
	}

	#startAll = () => {
		this.#entries.forEach((entry) => this.#start(entry));
		this.#watchPage();
	};

	/**
	 * Listens to the page only while a refresh depends on it. A listener that
	 * stays would keep the store of an unmounted map in memory.
	 */
	#watchPage() {
		const isNeeded =
			typeof document !== "undefined" &&
			!this.#isSuspended &&
			[...this.#entries.values()].some(
				(entry) =>
					entry.dueAt !== undefined && entry.source.pauseWhenHidden,
			);
		if (isNeeded === this.#isWatchingPage) {
			return;
		}
		this.#isWatchingPage = isNeeded;
		if (isNeeded) {
			document.addEventListener("visibilitychange", this.#startAll);
		} else {
			document.removeEventListener("visibilitychange", this.#startAll);
		}
	}
}

// `getState` identifies the store, so a store that nobody uses can be collected.
const schedules = new WeakMap<() => unknown, RefreshSchedule>();

export function getRefreshSchedule(getState: () => unknown): RefreshSchedule {
	let schedule = schedules.get(getState);
	if (!schedule) {
		schedule = new RefreshSchedule();
		schedules.set(getState, schedule);
	}
	return schedule;
}

export function createRefreshScheduleMiddleware(): Middleware {
	return (store) => {
		// Redux's MiddlewareAPI declares getState() as a method signature, not `this: void`,
		// and WeakMap lookup must use the exact function reference passed to thunks.
		// eslint-disable-next-line @typescript-eslint/unbound-method
		const getState = store.getState;
		return (next) => (action) => {
			const type =
				typeof action === "object" && action !== null
					? (action as {type?: unknown}).type
					: undefined;
			if (type === SUSPEND_FEATURE_SOURCE_REFRESH) {
				getRefreshSchedule(getState).suspend();
				return next(action);
			}
			if (type === RESUME_FEATURE_SOURCE_REFRESH) {
				getRefreshSchedule(getState).resume();
				return next(action);
			}
			const result = next(action);
			const schedule = schedules.get(getState);
			if (schedule && schedule.size > 0) {
				schedule.update(getState() as Record<string, unknown>);
			}
			return result;
		};
	};
}
