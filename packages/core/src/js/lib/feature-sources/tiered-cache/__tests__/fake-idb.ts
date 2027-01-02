export type FakeIdbOptions = {
	/** Force `open()` to fail with a named DOMException or `"blocked"`. */
	failOpenWith?:
		| "SecurityError"
		| "InvalidStateError"
		| "QuotaExceededError"
		| "blocked"
		| Error;
	/** Reject `put()` with `QuotaExceededError` once total stored bytes exceed this cap. */
	quotaBytes?: number;
	/** Reject every `put()` with `QuotaExceededError` (simulates 0-byte private browsing). */
	failQuotaAlways?: boolean;
};

type FakeStoreMap = Map<string, unknown>;

function makeDomError(name: string, message: string): Error {
	if (typeof DOMException !== "undefined") {
		return new DOMException(message, name);
	}
	const err = new Error(message);
	err.name = name;
	return err;
}

function estimateRawBytes(value: unknown): number {
	if (
		value &&
		typeof value === "object" &&
		"bytes" in value &&
		typeof (value as {bytes?: unknown}).bytes === "number"
	) {
		return (value as {bytes: number}).bytes;
	}
	try {
		return JSON.stringify(value).length;
	} catch {
		return 64;
	}
}

export type FakeIdbHarness = {
	factory: IDBFactory;
	/** Inject a raw (possibly corrupted) value directly under a storage key. */
	setRaw(
		dbName: string,
		storeName: string,
		key: string,
		value: unknown,
	): void;
	/** Inspect raw underlying records without going through the cache adapter. */
	getRaw(dbName: string, storeName: string, key: string): unknown;
	/** Count stored records in a database/store. */
	countRaw(dbName: string, storeName: string): number;
	/** Mutate fault controls dynamically mid-test. */
	controls: FakeIdbOptions;
	/** Number of `close()` calls observed. */
	getCloseCount(): number;
};

/**
 * Deterministic in-memory `IDBFactory` double for Vitest with fault injection
 * for quota errors, private-browsing/open failures, and record corruption.
 */
export function createFakeIndexedDb(
	initialOptions: FakeIdbOptions = {},
): FakeIdbHarness {
	const controls: FakeIdbOptions = {...initialOptions};
	const databases = new Map<string, Map<string, FakeStoreMap>>();
	let closeCount = 0;

	function getDbStores(dbName: string): Map<string, FakeStoreMap> {
		let stores = databases.get(dbName);
		if (!stores) {
			stores = new Map();
			databases.set(dbName, stores);
		}
		return stores;
	}

	function totalStoreBytes(storeMap: FakeStoreMap): number {
		let total = 0;
		for (const val of storeMap.values()) {
			total += estimateRawBytes(val);
		}
		return total;
	}

	function createRequest<T>(): {
		request: IDBRequest<T>;
		succeed(value: T): void;
		fail(error: Error): void;
	} {
		const req = {
			result: undefined as unknown as T,
			error: null as DOMException | null,
			onsuccess: null as ((ev: Event) => void) | null,
			onerror: null as ((ev: Event) => void) | null,
		};
		return {
			request: req as unknown as IDBRequest<T>,
			succeed(value: T) {
				req.result = value;
				queueMicrotask(() => {
					req.onsuccess?.(new Event("success"));
				});
			},
			fail(error: Error) {
				req.error = error as DOMException;
				queueMicrotask(() => {
					req.onerror?.(new Event("error"));
				});
			},
		};
	}

	function createDatabaseHandle(dbName: string): IDBDatabase {
		const stores = getDbStores(dbName);

		const dbHandle = {
			name: dbName,
			onversionchange: null as ((ev: Event) => void) | null,
			objectStoreNames: {
				contains(name: string) {
					return stores.has(name);
				},
			},
			createObjectStore(name: string) {
				if (!stores.has(name)) {
					stores.set(name, new Map());
				}
				return {} as IDBObjectStore;
			},
			close() {
				closeCount += 1;
			},
			transaction(storeName: string) {
				const storeMap = stores.get(storeName);
				if (!storeMap) {
					throw makeDomError(
						"NotFoundError",
						`Object store "${storeName}" not found`,
					);
				}

				const tx = {
					error: null as DOMException | null,
					oncomplete: null as ((ev: Event) => void) | null,
					onerror: null as ((ev: Event) => void) | null,
					onabort: null as ((ev: Event) => void) | null,
					objectStore(_name: string) {
						return objectStore;
					},
				};

				let pendingOps = 0;
				let txAborted = false;
				let txFinishScheduled = false;

				function scheduleCompleteCheck() {
					if (txFinishScheduled) {
						return;
					}
					txFinishScheduled = true;
					queueMicrotask(() => {
						txFinishScheduled = false;
						if (txAborted) {
							return;
						}
						if (pendingOps === 0) {
							tx.oncomplete?.(new Event("complete"));
						}
					});
				}

				function runOp<T>(fn: () => T): IDBRequest<T> {
					const {request, succeed, fail} = createRequest<T>();
					pendingOps += 1;
					queueMicrotask(() => {
						try {
							const result = fn();
							pendingOps -= 1;
							succeed(result);
							scheduleCompleteCheck();
						} catch (err) {
							pendingOps -= 1;
							txAborted = true;
							const error =
								err instanceof Error
									? err
									: new Error(String(err));
							tx.error = error as DOMException;
							fail(error);
							queueMicrotask(() => {
								tx.onabort?.(new Event("abort"));
							});
						}
					});
					return request;
				}

				const objectStore = {
					get(key: string) {
						return runOp(() => {
							const val = storeMap.get(key);
							return val === undefined
								? undefined
								: structuredClone(val);
						});
					},
					put(value: {key: string}) {
						return runOp(() => {
							if (controls.failQuotaAlways) {
								throw makeDomError(
									"QuotaExceededError",
									"Storage quota exceeded (simulated)",
								);
							}
							const incomingBytes = estimateRawBytes(value);
							const prevBytes = storeMap.has(value.key)
								? estimateRawBytes(storeMap.get(value.key))
								: 0;
							if (
								controls.quotaBytes !== undefined &&
								totalStoreBytes(storeMap) -
									prevBytes +
									incomingBytes >
									controls.quotaBytes
							) {
								throw makeDomError(
									"QuotaExceededError",
									"Storage quota exceeded (simulated)",
								);
							}
							storeMap.set(value.key, structuredClone(value));
							return value.key;
						});
					},
					delete(key: string) {
						return runOp(() => {
							storeMap.delete(key);
							return undefined;
						});
					},
					clear() {
						return runOp(() => {
							storeMap.clear();
							return undefined;
						});
					},
					getAll() {
						return runOp(() =>
							[...storeMap.values()].map((v) =>
								structuredClone(v),
							),
						);
					},
					getAllKeys() {
						return runOp(() => [...storeMap.keys()]);
					},
				};

				// Ensure readwrite transactions with zero ops still complete cleanly.
				scheduleCompleteCheck();

				return tx as unknown as IDBTransaction;
			},
		};

		return dbHandle as unknown as IDBDatabase;
	}

	const factory = {
		open(dbName: string, _version?: number) {
			const openReq = {
				result: undefined as unknown as IDBDatabase,
				error: null as DOMException | null,
				onupgradeneeded: null as ((ev: Event) => void) | null,
				onsuccess: null as ((ev: Event) => void) | null,
				onerror: null as ((ev: Event) => void) | null,
				onblocked: null as ((ev: Event) => void) | null,
			};

			queueMicrotask(() => {
				if (controls.failOpenWith === "blocked") {
					openReq.onblocked?.(new Event("blocked"));
					return;
				}
				if (controls.failOpenWith) {
					const err =
						controls.failOpenWith instanceof Error
							? controls.failOpenWith
							: makeDomError(
									controls.failOpenWith,
									`Simulated ${controls.failOpenWith}`,
								);
					openReq.error = err as DOMException;
					openReq.onerror?.(new Event("error"));
					return;
				}

				const isNew = !databases.has(dbName);
				const handle = createDatabaseHandle(dbName);
				openReq.result = handle;
				if (isNew) {
					openReq.onupgradeneeded?.(new Event("upgradeneeded"));
				}
				openReq.onsuccess?.(new Event("success"));
			});

			return openReq as unknown as IDBOpenDBRequest;
		},
	} as unknown as IDBFactory;

	return {
		factory,
		controls,
		setRaw(dbName, storeName, key, value) {
			const stores = getDbStores(dbName);
			let store = stores.get(storeName);
			if (!store) {
				store = new Map();
				stores.set(storeName, store);
			}
			store.set(key, value);
		},
		getRaw(dbName, storeName, key) {
			return databases.get(dbName)?.get(storeName)?.get(key);
		},
		countRaw(dbName, storeName) {
			return databases.get(dbName)?.get(storeName)?.size ?? 0;
		},
		getCloseCount() {
			return closeCount;
		},
	};
}
