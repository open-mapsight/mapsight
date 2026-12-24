/** Failures alone never lead to a longer wait than this. */
const MAX_BACKOFF_MS = 5 * 60_000;

/** One failure doubles the interval, three or more make it eight times as long. */
const MAX_DOUBLINGS = 3;

const MAX_JITTER_MS = 30_000;

/** A server can ask for a longer wait than that, but no page waits for days. */
const MAX_RETRY_AFTER_MS = 24 * 60 * 60_000;

/**
 * How long a refreshing source waits after a failed load, counted from the
 * failure.
 *
 * The wait is never shorter than the interval or than what the server asked for
 * with `Retry-After`. A random part of up to 20 percent is added, so that the
 * visitors of a page do not all return in the same second.
 */
export function getRetryDelay(
	interval: number,
	failures: number,
	retryAfterMs = 0,
): number {
	const backoff = Math.min(
		interval * 2 ** Math.min(failures, MAX_DOUBLINGS),
		MAX_BACKOFF_MS,
	);
	const delay = Math.max(interval, backoff, retryAfterMs);
	return delay + Math.random() * Math.min(delay * 0.2, MAX_JITTER_MS);
}

/**
 * Whether the device has no connection. A request that fails then says nothing
 * about the server.
 */
export function isDeviceOffline(): boolean {
	// React Native has a window, but it does not say whether it is online.
	// eslint-disable-next-line n/no-unsupported-features/node-builtins -- the navigator of the browser
	return typeof window !== "undefined" && window.navigator?.onLine === false;
}

/**
 * The date of HTTP, "Sun, 06 Nov 1994 08:49:37 GMT", or its older form
 * "Sunday, 06-Nov-94 08:49:37 GMT". `Date.parse()` alone reads almost anything
 * as a date, also "-45".
 */
const HTTP_DATE =
	/^[A-Z][a-z]+, \d{2}([ -])[A-Z][a-z]{2}\1\d{2,4} \d{2}:\d{2}:\d{2} GMT$/;

/**
 * Milliseconds to wait according to a `Retry-After` header, which holds whole
 * seconds or an HTTP date. Other values are ignored. A date is compared with the
 * `Date` header of the same response if there is one, because the clock of the
 * visitor may be wrong.
 */
export function parseRetryAfter(
	retryAfter: string | undefined,
	date: string | undefined,
): number | undefined {
	let waitMs = 0;
	if (retryAfter && /^\d+$/.test(retryAfter)) {
		waitMs = Number(retryAfter) * 1000;
	} else if (retryAfter && HTTP_DATE.test(retryAfter)) {
		const serverTime = date ? Date.parse(date) : NaN;
		waitMs =
			Date.parse(retryAfter) -
			(Number.isNaN(serverTime) ? Date.now() : serverTime);
	}
	return waitMs > 0 ? Math.min(waitMs, MAX_RETRY_AFTER_MS) : undefined;
}
