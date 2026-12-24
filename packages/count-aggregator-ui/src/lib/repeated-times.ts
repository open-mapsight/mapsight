const HOUR_MS = 60 * 60_000;

export const getHour = (time: number): number => Math.floor(time / HOUR_MS);

/**
 * Which of these times are in the second pass of the hour that repeats when clocks go back. Local
 * times without an offset jump back there.
 */
export function findRepeatedTimes(times: readonly number[]): boolean[] {
	if (times.length > 1 && times[0]! > times.at(-1)!) {
		return findRepeatedTimes([...times].reverse()).reverse();
	}

	let latest = -Infinity;
	let isRepeated = false;
	return times.map((time) => {
		if (time <= latest) {
			isRepeated = true;
		} else if (getHour(time) > getHour(latest)) {
			isRepeated = false;
		}
		latest = Math.max(latest, time);
		return isRepeated;
	});
}
