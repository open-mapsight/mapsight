import type createActionWatcher from "../../helpers/create-action-watcher";
import type {MapsightUiContext} from "../../types";

type ActionWatcher = ReturnType<typeof createActionWatcher>;

/**
 * Longer than visitors or proxies usually wait for a page, because hosts may
 * also render pages ahead of time from slow sources.
 */
const DEFAULT_AWAIT_TIMEOUT_MS = 60_000;

/**
 * Loads that a plugin requests with `async()` start after 10 ms. If the page was
 * rendered before that, the browser would not know that it has to load them.
 */
const MIN_AWAIT_TIMEOUT_MS = 20;

/** `setTimeout` runs longer delays at once. */
const MAX_TIMER_MS = 2 ** 31 - 1;

/**
 * Settles like `work`, but resolves after `timeoutMs` and warns, or when
 * `renderAsync()` ends without it. The watchers that `work` waits with stop then.
 */
export function settleWithin(
	context: MapsightUiContext,
	work: Promise<void>,
	watchers: ActionWatcher[],
	timeoutMs: number | undefined,
	getWarning: (timeoutMs: number) => string,
): Promise<void> {
	// `Number(process.env.SOME_TIMEOUT)` is NaN if the variable is not set.
	const delay =
		timeoutMs === undefined || Number.isNaN(timeoutMs)
			? DEFAULT_AWAIT_TIMEOUT_MS
			: timeoutMs;

	return new Promise((resolve, reject) => {
		let timer: ReturnType<typeof setTimeout> | undefined;
		const stop = () => {
			clearTimeout(timer);
			for (const watcher of watchers) {
				watcher.handler = null;
			}
			resolve();
		};
		if (delay > 0 && delay <= MAX_TIMER_MS) {
			timer = setTimeout(
				() => {
					console.warn(`[mapsight] ${getWarning(delay)}`);
					stop();
				},
				Math.max(delay, MIN_AWAIT_TIMEOUT_MS),
			);
		}
		context.renderSignal?.addEventListener("abort", stop);
		void work.then(resolve, reject).finally(() => clearTimeout(timer));
	});
}
