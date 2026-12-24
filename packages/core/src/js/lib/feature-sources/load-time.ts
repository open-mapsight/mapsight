import type {FeatureSourceData} from "@/lib/feature-sources/types";

// The document cache hands out data without a hint when it was fetched, and the
// same object can be confirmed by the server again later (HTTP 304).
const loadTimes = new WeakMap<FeatureSourceData, number>();

/** Notes when a server sent `data`, or confirmed that it is still current. */
export function rememberLoadTime(data: FeatureSourceData, time: number) {
	loadTimes.set(data, Math.max(time, loadTimes.get(data) ?? 0));
}

export function getLoadTime(
	data: FeatureSourceData | null | undefined,
): number | undefined {
	return data ? loadTimes.get(data) : undefined;
}
