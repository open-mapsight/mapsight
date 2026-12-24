import type createActionWatcher from "../../helpers/create-action-watcher";
import type {MapsightUiContext} from "../../types";

type ActionWatcher = ReturnType<typeof createActionWatcher>;

/**
 * Longer than visitors or proxies usually wait for a page, because hosts may
 * also render pages ahead of time from slow sources.
 */
const DEFAULT_AWAIT_TIMEOUT_MS = 60_000;

/** `setTimeout` runs longer delays at once. */
const MAX_TIMER_MS = 2 ** 31 - 1;

/**
 * Settles like `work`, but resolves after `timeoutMs` and warns. The watchers
 * that `work` waits with stop then, or when `renderAsync()` ends without it.
 */
export function settleWithin(
	context: MapsightUiContext,
	work: Promise<void>,
	watchers: ActionWatcher[],
	timeoutMs: number | undefined,
	getWarning: (timeoutMs: number) => string,
): Promise<void> {
	const stopWatchers = () => {
		for (const watcher of watchers) {
			watcher.handler = null;
		}
	};
	const signal = context.renderSignal;
	signal?.addEventListener("abort", stopWatchers);

	// `Number(process.env.SOME_TIMEOUT)` is NaN if the variable is not set.
	const delay =
		timeoutMs === undefined || Number.isNaN(timeoutMs)
			? DEFAULT_AWAIT_TIMEOUT_MS
			: timeoutMs;
	if (delay <= 0 || delay > MAX_TIMER_MS) {
		return work;
	}
	return new Promise((resolve, reject) => {
		const timer = setTimeout(() => {
			stopWatchers();
			console.warn(`[mapsight] ${getWarning(delay)}`);
			resolve();
		}, delay);
		const stopTimer = () => clearTimeout(timer);
		signal?.addEventListener("abort", stopTimer);
		void work.then(resolve, reject).finally(stopTimer);
	});
}
