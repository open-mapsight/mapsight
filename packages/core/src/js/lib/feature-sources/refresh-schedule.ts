import type {Middleware} from "@reduxjs/toolkit";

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

type Entry = {
	controllerName: string;
	sourceId: string;
	dueAt: number;
	/** The interval has passed, but the response is still missing. */
	isWaiting: boolean;
	timeout?: ReturnType<typeof setTimeout>;
	run: () => void;
};

/** The refresh timers of one store, at most one for each source. */
class RefreshSchedule {
	readonly #entries = new Map<string, Entry>();
	#isSuspended = false;

	get size() {
		return this.#entries.size;
	}

	/**
	 * Calls `refresh` once, `interval` milliseconds from now. If `request` takes
	 * longer than that, the call follows as soon as it has settled.
	 */
	add(
		controllerName: string,
		sourceId: string,
		interval: number,
		request: Promise<unknown>,
		refresh: () => void,
	) {
		const key = `${controllerName}\0${sourceId}`;
		clearTimeout(this.#entries.get(key)?.timeout);

		const now = Date.now();
		const limitAt = now + RESPONSE_LIMIT_MS;
		let isSettled = false;
		const entry: Entry = {
			controllerName,
			sourceId,
			dueAt: now + interval,
			isWaiting: false,
			run: () => {
				if (!isSettled && !entry.isWaiting && Date.now() < limitAt) {
					entry.isWaiting = true;
					entry.dueAt = limitAt;
					this.#start(entry);
					return;
				}
				this.#entries.delete(key);
				refresh();
			},
		};
		this.#entries.set(key, entry);
		this.#start(entry);

		const handleSettled = () => {
			isSettled = true;
			if (entry.isWaiting && this.#entries.get(key) === entry) {
				entry.dueAt = Date.now();
				this.#start(entry);
			}
		};
		void request.then(handleSettled, handleSettled);
	}

	suspend() {
		this.#isSuspended = true;
		this.#entries.forEach((entry) => clearTimeout(entry.timeout));
	}

	resume() {
		if (this.#isSuspended) {
			this.#isSuspended = false;
			this.#entries.forEach((entry) => this.#start(entry));
		}
	}

	pruneRemoved(state: Record<string, unknown>) {
		for (const [key, entry] of this.#entries) {
			const sources = state[entry.controllerName] as
				Record<string, unknown> | undefined;
			if (!sources || !(entry.sourceId in sources)) {
				clearTimeout(entry.timeout);
				this.#entries.delete(key);
			}
		}
	}

	#start(entry: Entry) {
		clearTimeout(entry.timeout);
		if (!this.#isSuspended) {
			entry.timeout = setTimeout(
				entry.run,
				Math.max(0, entry.dueAt - Date.now()),
			);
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
				schedule.pruneRemoved(getState() as Record<string, unknown>);
			}
			return result;
		};
	};
}
