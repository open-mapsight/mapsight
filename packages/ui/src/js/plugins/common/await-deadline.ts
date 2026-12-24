/**
 * Longer than visitors or proxies usually wait for a page, because hosts may
 * also render pages ahead of time from slow sources.
 */
const DEFAULT_AWAIT_TIMEOUT_MS = 60_000;

/** `setTimeout` runs longer delays at once. */
const MAX_TIMER_MS = 2 ** 31 - 1;

/** Settles like `work`, but calls `onTimeout` and resolves after `timeoutMs`. */
export function settleWithin(
	work: Promise<void>,
	timeoutMs: number | undefined,
	onTimeout: (timeoutMs: number) => void,
): Promise<void> {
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
			onTimeout(delay);
			resolve();
		}, delay);
		void work.then(resolve, reject).finally(() => clearTimeout(timer));
	});
}
