import type {TieredCacheEvictionPolicy} from "@/lib/feature-sources/tiered-cache/types";

export const DEFAULT_HYSTERESIS_RATIO = 0.8;
const BYTES_PER_MIB = 1_048_576;
const MIN_SIZE_MIB = 0.001;

export type EvictionCandidate = {
	id: string;
	bytes: number;
	lastAccessSeq: number;
	frequency: number;
	reloadCostMs: number;
	protected: boolean;
};

export type PlanEvictionsOptions = {
	maxBytes: number;
	maxEntries?: number;
	hysteresisRatio?: number;
	policy?: TieredCacheEvictionPolicy;
	/** Running GDSF inflation factor `L` from prior evictions (default `0`). */
	inflationL?: number;
};

export type EvictionPlan = {
	evictIds: string[];
	remainingBytes: number;
	remainingEntries: number;
	protectedBytes: number;
	protectedOverflow: boolean;
	nextInflationL: number;
};

export function clampHysteresisRatio(ratio: number | undefined): number {
	if (ratio === undefined || !Number.isFinite(ratio)) {
		return DEFAULT_HYSTERESIS_RATIO;
	}
	return Math.min(1, Math.max(0, ratio));
}

export function computeGdsfScore(
	candidate: Pick<EvictionCandidate, "bytes" | "frequency" | "reloadCostMs">,
	inflationL: number,
): number {
	const sizeMb = Math.max(candidate.bytes / BYTES_PER_MIB, MIN_SIZE_MIB);
	const frequency = Math.max(1, candidate.frequency);
	const reloadCost = Math.max(1, candidate.reloadCostMs);
	return inflationL + (frequency * reloadCost) / sizeMb;
}

/**
 * Pure, deterministic eviction planner supporting both LRU and GDSF priority
 * ordering with hysteresis and strict protected-entry overflow safety.
 */
export function planEvictions(
	candidates: readonly EvictionCandidate[],
	options: PlanEvictionsOptions,
): EvictionPlan {
	const maxBytes = Math.max(0, options.maxBytes);
	const maxEntries =
		options.maxEntries !== undefined && Number.isFinite(options.maxEntries)
			? Math.max(0, Math.floor(options.maxEntries))
			: undefined;
	const hysteresis = clampHysteresisRatio(options.hysteresisRatio);
	const policy = options.policy ?? "lru";
	let inflationL =
		options.inflationL !== undefined && Number.isFinite(options.inflationL)
			? Math.max(0, options.inflationL)
			: 0;

	let totalBytes = 0;
	let protectedBytes = 0;
	let totalEntries = candidates.length;
	const evictable: EvictionCandidate[] = [];

	for (const candidate of candidates) {
		const bytes = Math.max(0, candidate.bytes);
		totalBytes += bytes;
		if (candidate.protected) {
			protectedBytes += bytes;
		} else {
			evictable.push({...candidate, bytes});
		}
	}

	const exceedsBytes = totalBytes > maxBytes;
	const exceedsEntries =
		maxEntries !== undefined && totalEntries > maxEntries;
	if (!exceedsBytes && !exceedsEntries) {
		return {
			evictIds: [],
			remainingBytes: totalBytes,
			remainingEntries: totalEntries,
			protectedBytes,
			protectedOverflow: false,
			nextInflationL: inflationL,
		};
	}

	const targetBytes = exceedsBytes
		? Math.floor(maxBytes * hysteresis)
		: maxBytes;
	const targetEntries = maxEntries;

	const scored = evictable.map((candidate) => ({
		candidate,
		score: policy === "gdsf" ? computeGdsfScore(candidate, inflationL) : 0,
	}));

	scored.sort((a, b) => {
		if (policy === "gdsf" && a.score !== b.score) {
			return a.score - b.score;
		}
		if (a.candidate.lastAccessSeq !== b.candidate.lastAccessSeq) {
			return a.candidate.lastAccessSeq - b.candidate.lastAccessSeq;
		}
		return a.candidate.id < b.candidate.id
			? -1
			: a.candidate.id > b.candidate.id
				? 1
				: 0;
	});

	const evictIds: string[] = [];
	for (const {candidate, score} of scored) {
		const bytesOk = totalBytes <= targetBytes;
		const entriesOk =
			targetEntries === undefined || totalEntries <= targetEntries;
		if (bytesOk && entriesOk) {
			break;
		}
		evictIds.push(candidate.id);
		totalBytes = Math.max(0, totalBytes - candidate.bytes);
		totalEntries = Math.max(0, totalEntries - 1);
		if (policy === "gdsf" && score > inflationL) {
			inflationL = score;
		}
	}

	return {
		evictIds,
		remainingBytes: totalBytes,
		remainingEntries: totalEntries,
		protectedBytes,
		protectedOverflow: totalBytes > maxBytes,
		nextInflationL: inflationL,
	};
}
