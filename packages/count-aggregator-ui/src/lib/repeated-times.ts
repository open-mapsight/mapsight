const HOUR_MS = 60 * 60_000;

export const getHour = (time: number): number => Math.floor(time / HOUR_MS);

function findInAscendingTimes(times: readonly number[]): boolean[] {
	let latest = -Infinity;
	let isSecondPass = false;

	return times.map((time, index) => {
		if (!Number.isFinite(time)) {
			return false;
		}

		if (time < latest) {
			isSecondPass = true;
		} else if (getHour(time) > getHour(latest)) {
			isSecondPass = false;
		}
		// Hourly values do not jump back, they only repeat the hour. Within an hour, two readings
		// with the same time say nothing about the clock.
		const isSecondHour =
			time === latest &&
			getHour(times[index + 1] ?? Infinity) > getHour(time);
		latest = Math.max(latest, time);
		return isSecondPass || isSecondHour;
	});
}

/**
 * Which of these times are in the second pass of the hour that repeats when clocks go back. Local
 * times without an offset jump back there.
 */
export function findRepeatedTimes(times: readonly number[]): boolean[] {
	const direction = times.reduce(
		(sum, time, index) =>
			sum + (Math.sign(time - (times[index - 1] ?? time)) || 0),
		0,
	);

	return direction < 0
		? findInAscendingTimes([...times].reverse()).reverse()
		: findInAscendingTimes(times);
}
