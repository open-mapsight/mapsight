import type {FeatureSourceCache} from "@/lib/feature-sources/cache/types";
import {estimateTieredFeatureSourceBytes} from "@/lib/feature-sources/tiered-cache/estimate-bytes";
import {planEvictions} from "@/lib/feature-sources/tiered-cache/eviction";
import type {
	FeatureSourceBytesEstimator,
	IndexedDbErrorOperation,
	IndexedDbFallbackReason,
	IndexedDbTierOptions,
} from "@/lib/feature-sources/tiered-cache/types";
import type {FeatureSourceData} from "@/lib/feature-sources/types";

export const DEFAULT_IDB_NAME = "mapsight-feature-source-cache";
export const DEFAULT_IDB_STORE_NAME = "documents";
export const DEFAULT_IDB_VERSION = 1;
export const DEFAULT_IDB_MAX_BYTES = 50 * 1024 * 1024;
const RECORD_SCHEMA_VERSION = 1;

type StoredIdbRecord = {
	schemaVersion: typeof RECORD_SCHEMA_VERSION;
	key: string;
	data: FeatureSourceData;
	fetchedAt: number;
	ageSec?: number;
	etag?: string;
	lastModified?: string;
	cacheControl?: string;
	expires?: string;
	date?: string;
	bytes: number;
	lastAccessedAt: number;
};

type IdbEntryMeta = {
	bytes: number;
	lastAccessedAt: number;
};

export type IndexedDbTierCallbacks = {
	estimateBytes?: FeatureSourceBytesEstimator;
	now?: () => number;
	onFallback?: (
		reason: IndexedDbFallbackReason,
		operation: IndexedDbErrorOperation,
		error?: unknown,
		key?: string,
	) => void;
	onEvict?: (
		key: string,
		bytes: number,
		reason: "budget" | "quota" | "corrupt",
	) => void;
};

export type IndexedDbFeatureSourceCache = FeatureSourceCache & {
	keys(): string[];
	allKeys(): Promise<string[]>;
	clear(): Promise<void>;
	close(): void;
	isAvailable(): boolean;
	getTotalBytesSync(): number;
	getStatus(): {
		available: boolean;
		degradedReason: IndexedDbFallbackReason | null;
	};
};

function isQuotaError(error: unknown): boolean {
	if (!error || typeof error !== "object") {
		return false;
	}
	const err = error as {name?: unknown; code?: unknown};
	return (
		err.name === "QuotaExceededError" ||
		err.name === "NS_ERROR_DOM_QUOTA_REACHED" ||
		err.code === 22 ||
		err.code === 1014
	);
}

function isPrivateBrowsingError(error: unknown): boolean {
	if (!error || typeof error !== "object") {
		return false;
	}
	const name = (error as {name?: unknown}).name;
	return name === "SecurityError" || name === "InvalidStateError";
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isValidFeatureSourceData(value: unknown): value is FeatureSourceData {
	if (!isRecord(value)) {
		return false;
	}
	if (value.type !== undefined && value.type !== "FeatureCollection") {
		return false;
	}
	if (value.features !== undefined && !Array.isArray(value.features)) {
		return false;
	}
	return true;
}

function isValidIdbRecord(
	value: unknown,
	expectedStorageKey: string,
): value is StoredIdbRecord {
	if (!isRecord(value)) {
		return false;
	}
	if (value.schemaVersion !== RECORD_SCHEMA_VERSION) {
		return false;
	}
	if (value.key !== expectedStorageKey) {
		return false;
	}
	if (
		typeof value.fetchedAt !== "number" ||
		!Number.isFinite(value.fetchedAt)
	) {
		return false;
	}
	if (
		typeof value.bytes !== "number" ||
		!Number.isFinite(value.bytes) ||
		value.bytes < 0
	) {
		return false;
	}
	if (
		typeof value.lastAccessedAt !== "number" ||
		!Number.isFinite(value.lastAccessedAt)
	) {
		return false;
	}
	return isValidFeatureSourceData(value.data);
}

function resolveDefaultIndexedDbFactory(): IDBFactory | null {
	try {
		if (
			typeof globalThis !== "undefined" &&
			"indexedDB" in globalThis &&
			globalThis.indexedDB != null
		) {
			return globalThis.indexedDB;
		}
	} catch {
		// Accessing globalThis.indexedDB can throw SecurityError in restricted iframes.
	}
	return null;
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
	return new Promise<T>((resolve, reject) => {
		request.onsuccess = () => resolve(request.result);
		request.onerror = () =>
			reject(request.error ?? new Error("IndexedDB request failed"));
	});
}

function transactionDone(tx: IDBTransaction): Promise<void> {
	return new Promise<void>((resolve, reject) => {
		tx.oncomplete = () => resolve();
		tx.onerror = () =>
			reject(tx.error ?? new Error("IndexedDB transaction failed"));
		tx.onabort = () =>
			reject(tx.error ?? new Error("IndexedDB transaction aborted"));
	});
}

/**
 * Optional, SSR-safe IndexedDB warm tier (`tier: "idb"`).
 *
 * Gracefully degrades to a silent no-op when `indexedDB` is absent (SSR/Node),
 * blocked by private-browsing/storage policies, or over quota, and self-heals
 * corrupted entries by deleting them and returning `null`.
 */
export function createIndexedDbFeatureSourceCache(
	options: IndexedDbTierOptions & IndexedDbTierCallbacks = {},
): IndexedDbFeatureSourceCache {
	const dbName = options.dbName ?? DEFAULT_IDB_NAME;
	const storeName = options.storeName ?? DEFAULT_IDB_STORE_NAME;
	const version = options.version ?? DEFAULT_IDB_VERSION;
	const maxBytes =
		options.maxBytes !== undefined && Number.isFinite(options.maxBytes)
			? Math.max(0, options.maxBytes)
			: DEFAULT_IDB_MAX_BYTES;
	const maxEntries =
		options.maxEntries !== undefined && Number.isFinite(options.maxEntries)
			? Math.max(0, Math.floor(options.maxEntries))
			: undefined;
	const keyPrefix = options.keyPrefix ?? "";
	const estimator = options.estimateBytes ?? estimateTieredFeatureSourceBytes;
	const now = options.now ?? (() => Date.now());

	let db: IDBDatabase | null = null;
	let openPromise: Promise<IDBDatabase | null> | null = null;
	let degradedReason: IndexedDbFallbackReason | null = null;
	let unavailableReported = false;
	let metaHydrated = false;
	let accessSeq = 0;

	const metaByKey = new Map<string, IdbEntryMeta>();
	let totalBytes = 0;

	function toStorageKey(key: string): string {
		return keyPrefix ? `${keyPrefix}${key}` : key;
	}

	function fromStorageKey(storageKey: string): string | null {
		if (!keyPrefix) {
			return storageKey;
		}
		return storageKey.startsWith(keyPrefix)
			? storageKey.slice(keyPrefix.length)
			: null;
	}

	function reportFallback(
		reason: IndexedDbFallbackReason,
		operation: IndexedDbErrorOperation,
		error?: unknown,
		key?: string,
	): void {
		try {
			options.onFallback?.(reason, operation, error, key);
		} catch {
			// Telemetry hooks must never break cache calls.
		}
		if (error !== undefined) {
			try {
				options.onError?.(error, {operation, reason, key});
			} catch {
				// Observer errors must never crash callers.
			}
		}
	}

	function getFactory(): IDBFactory | null {
		if (options.indexedDB !== undefined) {
			return options.indexedDB;
		}
		return resolveDefaultIndexedDbFactory();
	}

	function setMeta(key: string, bytes: number, lastAccessedAt: number): void {
		const prev = metaByKey.get(key);
		if (prev) {
			totalBytes = Math.max(0, totalBytes - prev.bytes);
		}
		const safeBytes = Math.max(0, bytes);
		metaByKey.set(key, {bytes: safeBytes, lastAccessedAt});
		totalBytes += safeBytes;
	}

	function removeMeta(key: string): number {
		const prev = metaByKey.get(key);
		if (!prev) {
			return 0;
		}
		metaByKey.delete(key);
		totalBytes = Math.max(0, totalBytes - prev.bytes);
		return prev.bytes;
	}

	async function hydrateMetaFromDb(database: IDBDatabase): Promise<void> {
		if (metaHydrated) {
			return;
		}
		metaHydrated = true;
		try {
			const tx = database.transaction(storeName, "readonly");
			const store = tx.objectStore(storeName);
			const all = await requestToPromise<unknown[]>(store.getAll());
			for (const raw of all) {
				if (!isRecord(raw) || typeof raw.key !== "string") {
					continue;
				}
				const logicalKey = fromStorageKey(raw.key);
				if (logicalKey === null) {
					continue;
				}
				if (
					typeof raw.bytes === "number" &&
					Number.isFinite(raw.bytes) &&
					typeof raw.lastAccessedAt === "number" &&
					Number.isFinite(raw.lastAccessedAt)
				) {
					setMeta(logicalKey, raw.bytes, raw.lastAccessedAt);
				}
			}
		} catch {
			// Best-effort index hydration; individual reads still validate entries.
		}
	}

	async function openDb(): Promise<IDBDatabase | null> {
		if (degradedReason !== null) {
			return null;
		}
		if (db) {
			return db;
		}
		if (openPromise) {
			return openPromise;
		}

		const factory = getFactory();
		if (!factory) {
			degradedReason = "unavailable";
			if (!unavailableReported) {
				unavailableReported = true;
				reportFallback("unavailable", "open");
			}
			return null;
		}

		openPromise = new Promise<IDBDatabase | null>((resolve) => {
			let settled = false;
			const finish = (database: IDBDatabase | null) => {
				if (settled) {
					return;
				}
				settled = true;
				openPromise = null;
				resolve(database);
			};

			try {
				const request = factory.open(dbName, version);
				request.onupgradeneeded = () => {
					const database = request.result;
					if (!database.objectStoreNames.contains(storeName)) {
						database.createObjectStore(storeName, {keyPath: "key"});
					}
				};
				request.onsuccess = () => {
					const database = request.result;
					db = database;
					database.onversionchange = () => {
						database.close();
						if (db === database) {
							db = null;
						}
					};
					finish(database);
				};
				request.onerror = () => {
					const err =
						request.error ?? new Error("IndexedDB open failed");
					const reason: IndexedDbFallbackReason =
						isPrivateBrowsingError(err)
							? "private-browsing"
							: isQuotaError(err)
								? "quota"
								: "error";
					degradedReason = reason;
					reportFallback(reason, "open", err);
					finish(null);
				};
				request.onblocked = () => {
					const err = new Error("IndexedDB open blocked");
					degradedReason = "error";
					reportFallback("error", "open", err);
					finish(null);
				};
			} catch (err) {
				const reason: IndexedDbFallbackReason = isPrivateBrowsingError(
					err,
				)
					? "private-browsing"
					: isQuotaError(err)
						? "quota"
						: "error";
				degradedReason = reason;
				reportFallback(reason, "open", err);
				finish(null);
			}
		});

		const opened = await openPromise;
		if (opened) {
			await hydrateMetaFromDb(opened);
		}
		return opened;
	}

	async function deleteStorageKeys(
		database: IDBDatabase,
		logicalKeys: readonly string[],
	): Promise<void> {
		if (logicalKeys.length === 0) {
			return;
		}
		const tx = database.transaction(storeName, "readwrite");
		const store = tx.objectStore(storeName);
		for (const logicalKey of logicalKeys) {
			store.delete(toStorageKey(logicalKey));
		}
		await transactionDone(tx);
	}

	async function writeRecord(
		database: IDBDatabase,
		record: StoredIdbRecord,
	): Promise<void> {
		const tx = database.transaction(storeName, "readwrite");
		const store = tx.objectStore(storeName);
		const req = store.put(record);
		await Promise.all([requestToPromise(req), transactionDone(tx)]);
	}

	async function evictEntries(
		database: IDBDatabase,
		targetBytes: number,
		reason: "budget" | "quota",
		protectedKey?: string,
		overrideMaxEntries?: number,
	): Promise<string[]> {
		const candidates = [...metaByKey.entries()].map(([key, meta]) => ({
			id: key,
			bytes: meta.bytes,
			lastAccessSeq: meta.lastAccessedAt,
			frequency: 1,
			reloadCostMs: 1,
			protected: key === protectedKey,
		}));
		const plan = planEvictions(candidates, {
			maxBytes: Math.max(0, targetBytes),
			maxEntries: overrideMaxEntries,
			hysteresisRatio: 1,
			policy: "lru",
		});
		if (plan.evictIds.length === 0) {
			return [];
		}
		try {
			await deleteStorageKeys(database, plan.evictIds);
			for (const victimKey of plan.evictIds) {
				const bytes = removeMeta(victimKey);
				options.onEvict?.(victimKey, bytes, reason);
			}
			return plan.evictIds;
		} catch (err) {
			reportFallback(isQuotaError(err) ? "quota" : "error", "evict", err);
			return [];
		}
	}

	function nextAccessStamp(): number {
		const stamp = now() * 1000 + (++accessSeq % 1000);
		return stamp;
	}

	return {
		async get(key) {
			const database = await openDb();
			if (!database) {
				return null;
			}
			const storageKey = toStorageKey(key);
			try {
				const tx = database.transaction(storeName, "readonly");
				const store = tx.objectStore(storeName);
				const raw: unknown = await requestToPromise(
					store.get(storageKey),
				);
				if (raw === undefined || raw === null) {
					removeMeta(key);
					return null;
				}
				if (!isValidIdbRecord(raw, storageKey)) {
					const bytes = removeMeta(key);
					try {
						await deleteStorageKeys(database, [key]);
					} catch {
						// Best-effort self-heal deletion.
					}
					options.onEvict?.(key, bytes, "corrupt");
					reportFallback("corrupt", "get", undefined, key);
					return null;
				}

				// Keep reads read-only (avoid structured-clone + disk write
				// amplification on mobile); track session LRU recency in memory.
				setMeta(key, raw.bytes, nextAccessStamp());

				return {
					key,
					data: raw.data,
					fetchedAt: raw.fetchedAt,
					ageSec: raw.ageSec,
					etag: raw.etag,
					lastModified: raw.lastModified,
					cacheControl: raw.cacheControl,
					expires: raw.expires,
					date: raw.date,
					bytes: raw.bytes,
					tier: "idb",
				};
			} catch (err) {
				const reason: IndexedDbFallbackReason = isPrivateBrowsingError(
					err,
				)
					? "private-browsing"
					: "error";
				reportFallback(reason, "get", err, key);
				return null;
			}
		},

		async put(key, entry) {
			const database = await openDb();
			if (!database) {
				return;
			}
			const bytes = entry.bytes > 0 ? entry.bytes : estimator(entry.data);
			if (maxBytes === 0 || bytes > maxBytes || maxEntries === 0) {
				return;
			}
			const storageKey = toStorageKey(key);
			const stamp = nextAccessStamp();
			const record: StoredIdbRecord = {
				schemaVersion: RECORD_SCHEMA_VERSION,
				key: storageKey,
				data: entry.data,
				fetchedAt: entry.fetchedAt,
				ageSec: entry.ageSec,
				etag: entry.etag,
				lastModified: entry.lastModified,
				cacheControl: entry.cacheControl,
				expires: entry.expires,
				date: entry.date,
				bytes,
				lastAccessedAt: stamp,
			};

			try {
				await writeRecord(database, record);
				setMeta(key, bytes, stamp);
			} catch (err) {
				if (!isQuotaError(err)) {
					const reason: IndexedDbFallbackReason =
						isPrivateBrowsingError(err)
							? "private-browsing"
							: "error";
					reportFallback(reason, "put", err, key);
					return;
				}

				// QuotaExceededError recovery: free LRU space and retry once.
				reportFallback("quota", "put", err, key);
				const reclaimTarget = Math.max(
					0,
					totalBytes -
						Math.max(bytes * 2, Math.floor(totalBytes / 2)),
				);
				await evictEntries(database, reclaimTarget, "quota", key);

				try {
					await writeRecord(database, record);
					setMeta(key, bytes, stamp);
				} catch (retryErr) {
					reportFallback(
						isQuotaError(retryErr) ? "quota" : "error",
						"put",
						retryErr,
						key,
					);
					return;
				}
			}

			if (
				totalBytes > maxBytes ||
				(maxEntries !== undefined && metaByKey.size > maxEntries)
			) {
				await evictEntries(
					database,
					Math.floor(maxBytes * 0.8),
					"budget",
					key,
					maxEntries,
				);
			}
		},

		async delete(key) {
			removeMeta(key);
			const database = await openDb();
			if (!database) {
				return;
			}
			try {
				await deleteStorageKeys(database, [key]);
			} catch (err) {
				reportFallback("error", "delete", err, key);
			}
		},

		async estimateTotalBytes() {
			await openDb();
			return totalBytes;
		},

		async evictLRU(targetBytes) {
			const database = await openDb();
			if (!database) {
				return [];
			}
			return evictEntries(database, targetBytes, "budget");
		},

		keys() {
			return [...metaByKey.keys()];
		},

		async allKeys() {
			const database = await openDb();
			if (!database) {
				return [];
			}
			try {
				const tx = database.transaction(storeName, "readonly");
				const store = tx.objectStore(storeName);
				const rawKeys = await requestToPromise<IDBValidKey[]>(
					store.getAllKeys(),
				);
				const out: string[] = [];
				for (const rawKey of rawKeys) {
					if (typeof rawKey !== "string") {
						continue;
					}
					const logical = fromStorageKey(rawKey);
					if (logical !== null) {
						out.push(logical);
					}
				}
				return out;
			} catch (err) {
				reportFallback("error", "keys", err);
				return [...metaByKey.keys()];
			}
		},

		async clear() {
			const existingKeys = [...metaByKey.keys()];
			metaByKey.clear();
			totalBytes = 0;
			const database = await openDb();
			if (!database) {
				return;
			}
			try {
				if (keyPrefix) {
					await deleteStorageKeys(database, existingKeys);
				} else {
					const tx = database.transaction(storeName, "readwrite");
					tx.objectStore(storeName).clear();
					await transactionDone(tx);
				}
			} catch (err) {
				reportFallback("error", "clear", err);
			}
		},

		close() {
			if (db) {
				db.close();
				db = null;
			}
			openPromise = null;
		},

		isAvailable() {
			if (degradedReason !== null) {
				return false;
			}
			return getFactory() !== null;
		},

		getTotalBytesSync() {
			return totalBytes;
		},

		getStatus() {
			return {
				available: degradedReason === null && getFactory() !== null,
				degradedReason,
			};
		},
	};
}
