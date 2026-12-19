/**
 * Default hysteresis factor: when resident bytes strictly exceed `capBytes`,
 * evict unprotected entries down to `Math.floor(capBytes * 0.8)` to avoid
 * oscillation at the cap boundary.
 */
export const DEFAULT_EVICTION_HYSTERESIS = 0.8;

const BYTES_PER_MIB = 1024 * 1024;

/**
 * Lower bound on `sizeMB` (1 byte expressed in MiB) so zero-byte or tiny
 * entries never divide by zero or produce `Infinity`/`NaN`.
 */
export const MIN_EVICTION_SIZE_MB = 1 / BYTES_PER_MIB;

/**
 * Upper bound (1 TiB, far beyond any real browser heap) for a single entry's
 * byte size in eviction accounting. Keeps resident-byte sums finite and exact
 * (below `Number.MAX_SAFE_INTEGER` for up to 8192 saturated entries).
 */
export const MAX_EVICTION_ENTRY_BYTES = 2 ** 40;

/**
 * Upper bound for GDSF scores and the inflation factor `L`. Score and clock
 * arithmetic saturates here instead of overflowing to `Infinity`.
 */
export const MAX_GDSF_SCORE = Number.MAX_VALUE;

export type EvictionPolicy = "gdsf" | "lru";

export type ReloadCostMapping =
	ReadonlyMap<string, number> | Readonly<Record<string, number | undefined>>;

export type EvictionCandidate = {
	key: string;
	bytes: number;
	frequency?: number;
	reloadCost?: number;
	/**
	 * Optional precomputed GDSF priority score `H`. Ignored for keys overridden
	 * by `reloadCostByKey`.
	 */
	score?: number;
	/**
	 * Inflation factor `L` at the entry's last access; used together with
	 * `reloadCostByKey` overrides to preserve staleness aging.
	 */
	baseInflation?: number;
	/** Monotonic access sequence used for LRU ordering and deterministic tie-breaking. */
	lastAccessedSeq?: number;
};

export type EvictionBudgetOptions = {
	/** Hard budget cap in bytes. Eviction triggers only when total bytes strictly exceed `capBytes`. */
	capBytes: number;
	/** Target fill fraction in `[0, 1]` after eviction. Defaults to {@link DEFAULT_EVICTION_HYSTERESIS} (`0.8`). */
	hysteresis?: number;
	/**
	 * Keys that must never be evicted, even if protected bytes alone exceed
	 * `capBytes`. A bare string is treated as a single key.
	 */
	protectedKeys?: string | Iterable<string>;
	/** Eviction ranking policy. Defaults to `"gdsf"`. */
	policy?: EvictionPolicy;
	/** Optional per-key reload cost overrides (defaults to entry reloadCost or `1`). */
	reloadCostByKey?: ReloadCostMapping;
};

export type PlanGdsfEvictionOptions = EvictionBudgetOptions & {
	/** Current GDSF inflation factor `L`. Defaults to `0`. */
	inflationFactor?: number;
};

export type EvictionPlan = {
	/** Whether eviction was triggered (`transientPeakBytes > capBytes`). */
	triggered: boolean;
	/** Total bytes across all entries before eviction ran. */
	transientPeakBytes: number;
	/** Remaining bytes across all entries after planned evictions. */
	settledBytes: number;
	/** Target byte ceiling `Math.floor(capBytes * hysteresis)`. */
	targetBytes: number;
	/** Keys selected for eviction, in eviction order. Guaranteed disjoint from `protectedKeys`. */
	evictedKeys: string[];
	/** Total bytes held by protected entries. */
	protectedBytes: number;
	/** True when protected entries alone exceed `capBytes`. */
	overflowed: boolean;
	/** Updated GDSF inflation factor `L` after evicting `evictedKeys`. */
	nextInflationFactor: number;
};

export type GdsfEntryState = {
	key: string;
	sizeBytes: number;
	frequency: number;
	reloadCost: number;
	score: number;
	baseInflation: number;
	lastAccessedSeq: number;
};

export type GdsfEvictionPlannerOptions = {
	/** Initial inflation factor `L`. Defaults to `0`. */
	initialInflationFactor?: number;
	/** Default reload cost for entries that do not supply one. Defaults to `1`. */
	defaultReloadCost?: number;
};

export type GdsfEvictionPlanner = {
	recordPut(
		key: string,
		sizeBytes: number,
		reloadCost?: number,
	): GdsfEntryState;
	recordAccess(
		key: string,
		options?: {sizeBytes?: number; reloadCost?: number},
	): GdsfEntryState | null;
	remove(key: string): boolean;
	clear(): void;
	getInflationFactor(): number;
	getEntry(key: string): GdsfEntryState | undefined;
	entries(): GdsfEntryState[];
	planEviction(options: EvictionBudgetOptions): EvictionPlan;
	evict(options: EvictionBudgetOptions): EvictionPlan;
};

/**
 * Clamp a score or inflation factor into `[0, MAX_GDSF_SCORE]`. `NaN` and
 * negative values fall back to `fallback`; `+Infinity` saturates.
 */
function clampScore(value: number, fallback: number): number {
	if (Number.isNaN(value) || value < 0) {
		return fallback;
	}
	return Math.min(value, MAX_GDSF_SCORE);
}

/**
 * Treat a bare string as one identifier instead of iterating its characters
 * (strings are `Iterable<string>` too).
 */
function toStringIterable(
	value: string | Iterable<string> | null | undefined,
): Iterable<string> {
	if (value == null) {
		return [];
	}
	return typeof value === "string" ? [value] : value;
}

/**
 * Normalize an entry size for eviction accounting into whole integer bytes in
 * `[0, MAX_EVICTION_ENTRY_BYTES]`: `NaN`, negative values, and `-Infinity`
 * become `0`; fractional positive sizes round up (`Math.ceil`) so budgets
 * never undercount; `+Infinity` and oversized values saturate at
 * {@link MAX_EVICTION_ENTRY_BYTES}.
 */
export function normalizeEvictionBytes(bytes: number): number {
	if (Number.isNaN(bytes) || bytes <= 0) {
		return 0;
	}
	return Math.min(Math.ceil(bytes), MAX_EVICTION_ENTRY_BYTES);
}

function normalizeFrequency(frequency: number | undefined): number {
	return frequency !== undefined &&
		Number.isFinite(frequency) &&
		frequency > 0
		? frequency
		: 1;
}

function normalizeReloadCost(
	reloadCost: number | undefined,
	fallback = 1,
): number {
	return reloadCost !== undefined &&
		Number.isFinite(reloadCost) &&
		reloadCost > 0
		? reloadCost
		: fallback;
}

function normalizeHysteresis(hysteresis: number | undefined): number {
	if (hysteresis === undefined || !Number.isFinite(hysteresis)) {
		return DEFAULT_EVICTION_HYSTERESIS;
	}
	return Math.min(1, Math.max(0, hysteresis));
}

function normalizeCapBytes(capBytes: number): number {
	if (capBytes === Infinity) {
		return Infinity;
	}
	if (!Number.isFinite(capBytes) || capBytes < 0) {
		return 0;
	}
	return capBytes;
}

function isReadonlyMap<K, V>(
	value: ReadonlyMap<K, V> | Readonly<Record<string, V | undefined>>,
): value is ReadonlyMap<K, V> {
	return value instanceof Map;
}

function getReloadCostOverride(
	mapping: ReloadCostMapping | undefined,
	key: string,
): number | undefined {
	if (!mapping) {
		return undefined;
	}
	if (isReadonlyMap(mapping)) {
		return mapping.get(key);
	}
	if (Object.hasOwn(mapping, key)) {
		return mapping[key];
	}
	return undefined;
}

/**
 * Compute a Greedy-Dual-Size-Frequency (GDSF) priority score:
 *
 * `H = L + (frequency * reloadCost) / sizeMB`
 *
 * where `sizeMB = Math.max(bytes / (1024 * 1024), MIN_EVICTION_SIZE_MB)`.
 */
export function computeGdsfScore(params: {
	inflationFactor: number;
	frequency: number;
	sizeBytes: number;
	reloadCost?: number;
}): number {
	const baseL = clampScore(params.inflationFactor, 0);
	const frequency = normalizeFrequency(params.frequency);
	const reloadCost = normalizeReloadCost(params.reloadCost);
	const sizeMB = Math.max(
		normalizeEvictionBytes(params.sizeBytes) / BYTES_PER_MIB,
		MIN_EVICTION_SIZE_MB,
	);
	// Each step saturates at MAX_GDSF_SCORE, so the result is always finite and
	// never below `baseL` (keeping `L` monotonic).
	const numerator = clampScore(frequency * reloadCost, 0);
	const increment = clampScore(numerator / sizeMB, 0);
	return clampScore(baseL + increment, baseL);
}

/**
 * Pure, deterministic GDSF / LRU eviction planner with hysteresis and strict
 * protection-set overflow safety.
 */
export function planGdsfEviction(
	entries: Iterable<EvictionCandidate>,
	options: PlanGdsfEvictionOptions,
): EvictionPlan {
	const capBytes = normalizeCapBytes(options.capBytes);
	const hysteresis = normalizeHysteresis(options.hysteresis);
	const targetBytes =
		capBytes === Infinity ? Infinity : Math.floor(capBytes * hysteresis);
	const capBytesBig =
		capBytes === Infinity ? null : BigInt(Math.floor(capBytes));
	const targetBytesBig =
		targetBytes === Infinity ? null : BigInt(targetBytes);
	const policy: EvictionPolicy = options.policy ?? "gdsf";
	const initialInflation = clampScore(options.inflationFactor ?? 0, 0);
	const protectedSet = new Set<string>(
		toStringIterable(options.protectedKeys),
	);

	// Track aggregate totals in BigInt so subtracting many large/saturated
	// entries never loses precision on remaining small entries or drifts via
	// floating-point rounding.
	let transientPeakBytesBig = 0n;
	let protectedBytesBig = 0n;

	type RankedCandidate = {
		key: string;
		bytes: number;
		score: number;
		lastAccessedSeq: number;
	};

	const unprotected: RankedCandidate[] = [];
	let fallbackSeq = 0;

	for (const entry of entries) {
		const bytes = normalizeEvictionBytes(entry.bytes);
		const bytesBig = BigInt(bytes);
		transientPeakBytesBig += bytesBig;

		if (protectedSet.has(entry.key)) {
			protectedBytesBig += bytesBig;
			continue;
		}

		const overrideCost = getReloadCostOverride(
			options.reloadCostByKey,
			entry.key,
		);
		const hasValidOverride =
			overrideCost !== undefined &&
			Number.isFinite(overrideCost) &&
			overrideCost > 0;

		const score =
			!hasValidOverride &&
			entry.score !== undefined &&
			!Number.isNaN(entry.score)
				? clampScore(entry.score, 0)
				: computeGdsfScore({
						inflationFactor:
							entry.baseInflation !== undefined
								? clampScore(
										entry.baseInflation,
										initialInflation,
									)
								: initialInflation,
						frequency: normalizeFrequency(entry.frequency),
						sizeBytes: bytes,
						reloadCost: hasValidOverride
							? overrideCost
							: normalizeReloadCost(entry.reloadCost),
					});

		const lastAccessedSeq =
			entry.lastAccessedSeq !== undefined &&
			Number.isFinite(entry.lastAccessedSeq)
				? entry.lastAccessedSeq
				: fallbackSeq;
		fallbackSeq += 1;

		unprotected.push({
			key: entry.key,
			bytes,
			score,
			lastAccessedSeq,
		});
	}

	const transientPeakBytes = Number(transientPeakBytesBig);
	const protectedBytes = Number(protectedBytesBig);
	const overflowed = capBytesBig !== null && protectedBytesBig > capBytesBig;
	const triggered =
		capBytesBig !== null && transientPeakBytesBig > capBytesBig;

	if (!triggered) {
		return {
			triggered: false,
			transientPeakBytes,
			settledBytes: transientPeakBytes,
			targetBytes,
			evictedKeys: [],
			protectedBytes,
			overflowed,
			nextInflationFactor: initialInflation,
		};
	}

	unprotected.sort((a, b) => {
		if (policy === "gdsf" && a.score !== b.score) {
			return a.score - b.score;
		}
		if (a.lastAccessedSeq !== b.lastAccessedSeq) {
			return a.lastAccessedSeq - b.lastAccessedSeq;
		}
		return a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
	});

	const evictedKeys: string[] = [];
	let remainingBytesBig = transientPeakBytesBig;
	let nextInflationFactor = initialInflation;

	for (const candidate of unprotected) {
		if (targetBytesBig !== null && remainingBytesBig <= targetBytesBig) {
			break;
		}
		evictedKeys.push(candidate.key);
		remainingBytesBig -= BigInt(candidate.bytes);
		if (policy === "gdsf" && candidate.score > nextInflationFactor) {
			// Candidate scores are already clamped to [0, MAX_GDSF_SCORE].
			nextInflationFactor = candidate.score;
		}
	}

	return {
		triggered: true,
		transientPeakBytes,
		settledBytes: Number(remainingBytesBig),
		targetBytes,
		evictedKeys,
		protectedBytes,
		overflowed,
		nextInflationFactor,
	};
}

/**
 * Stateful Greedy-Dual-Size-Frequency (GDSF) eviction planner that tracks
 * per-key frequency, size, reload cost, access order, and the monotonically
 * advancing inflation factor `L`.
 */
export function createGdsfEvictionPlanner(
	options: GdsfEvictionPlannerOptions = {},
): GdsfEvictionPlanner {
	const defaultReloadCost = normalizeReloadCost(options.defaultReloadCost, 1);
	let inflationFactor = clampScore(options.initialInflationFactor ?? 0, 0);
	let accessSeq = 0;
	const stateByKey = new Map<string, GdsfEntryState>();

	function buildCandidates(): EvictionCandidate[] {
		const candidates: EvictionCandidate[] = [];
		for (const entry of stateByKey.values()) {
			candidates.push({
				key: entry.key,
				bytes: entry.sizeBytes,
				frequency: entry.frequency,
				reloadCost: entry.reloadCost,
				score: entry.score,
				baseInflation: entry.baseInflation,
				lastAccessedSeq: entry.lastAccessedSeq,
			});
		}
		return candidates;
	}

	return {
		recordPut(key, sizeBytes, reloadCost) {
			const existing = stateByKey.get(key);
			const normalizedSize = normalizeEvictionBytes(sizeBytes);
			const frequency = existing ? existing.frequency + 1 : 1;
			const resolvedReloadCost = normalizeReloadCost(
				reloadCost,
				existing?.reloadCost ?? defaultReloadCost,
			);
			const baseInflation = inflationFactor;
			const score = computeGdsfScore({
				inflationFactor: baseInflation,
				frequency,
				sizeBytes: normalizedSize,
				reloadCost: resolvedReloadCost,
			});
			const entry: GdsfEntryState = {
				key,
				sizeBytes: normalizedSize,
				frequency,
				reloadCost: resolvedReloadCost,
				score,
				baseInflation,
				lastAccessedSeq: ++accessSeq,
			};
			stateByKey.set(key, entry);
			return {...entry};
		},

		recordAccess(key, accessOptions) {
			const existing = stateByKey.get(key);
			if (!existing) {
				return null;
			}
			const frequency = existing.frequency + 1;
			const sizeBytes =
				accessOptions?.sizeBytes !== undefined
					? normalizeEvictionBytes(accessOptions.sizeBytes)
					: existing.sizeBytes;
			const reloadCost =
				accessOptions?.reloadCost !== undefined
					? normalizeReloadCost(
							accessOptions.reloadCost,
							existing.reloadCost,
						)
					: existing.reloadCost;
			const baseInflation = inflationFactor;
			const score = computeGdsfScore({
				inflationFactor: baseInflation,
				frequency,
				sizeBytes,
				reloadCost,
			});
			const updated: GdsfEntryState = {
				key,
				sizeBytes,
				frequency,
				reloadCost,
				score,
				baseInflation,
				lastAccessedSeq: ++accessSeq,
			};
			stateByKey.set(key, updated);
			return {...updated};
		},

		remove(key) {
			return stateByKey.delete(key);
		},

		clear() {
			stateByKey.clear();
			inflationFactor = 0;
			accessSeq = 0;
		},

		getInflationFactor() {
			return inflationFactor;
		},

		getEntry(key) {
			const entry = stateByKey.get(key);
			return entry ? {...entry} : undefined;
		},

		entries() {
			return [...stateByKey.values()].map((entry) => ({...entry}));
		},

		planEviction(budgetOptions) {
			return planGdsfEviction(buildCandidates(), {
				...budgetOptions,
				inflationFactor,
			});
		},

		evict(budgetOptions) {
			const plan = planGdsfEviction(buildCandidates(), {
				...budgetOptions,
				inflationFactor,
			});
			for (const key of plan.evictedKeys) {
				stateByKey.delete(key);
			}
			// `L` only ever advances (until `clear()`).
			inflationFactor = Math.max(
				inflationFactor,
				clampScore(plan.nextInflationFactor, inflationFactor),
			);
			return plan;
		},
	};
}
