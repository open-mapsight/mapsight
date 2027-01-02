import {configureStore} from "@reduxjs/toolkit";
import {afterEach, describe, expect, it, vi} from "vitest";

import {createStorage} from "./local-storage";

type MockStorage = {
	readonly length: number;
	clear(): void;
	getItem(key: string): string | null;
	key(index: number): string | null;
	removeItem(key: string): void;
	setItem(key: string, value: string): void;
};

function createMemoryStorage(): MockStorage {
	const store = new Map<string, string>();
	return {
		get length() {
			return store.size;
		},
		clear() {
			store.clear();
		},
		getItem(key: string) {
			return store.has(key) ? (store.get(key) ?? null) : null;
		},
		key(index: number) {
			return Array.from(store.keys())[index] ?? null;
		},
		removeItem(key: string) {
			store.delete(key);
		},
		setItem(key: string, value: string) {
			store.set(key, value);
		},
	};
}

function stubWindowWithStorage(storage: MockStorage | undefined) {
	vi.stubGlobal("window", {localStorage: storage});
}

describe("createStorage", () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it("throws when accessed without a storageKey and works after setStorageKey", () => {
		const backing = createMemoryStorage();
		stubWindowWithStorage(backing);
		const storage = createStorage();
		const store = configureStore({
			reducer: (
				state: {app: {theme: string}} = {app: {theme: "light"}},
			) => state,
		});

		expect(() => storage.getLocalStorageState()).toThrow(
			/@mapsight\/lib-redux: Cannot access local storage without a key/,
		);
		expect(() => storage.setLocalStorageState({a: 1})).toThrow(
			/@mapsight\/lib-redux: Cannot access local storage without a key/,
		);
		expect(() => storage.updateLocalStorageState(["a"], 1)).toThrow(
			/@mapsight\/lib-redux: Cannot access local storage without a key/,
		);
		expect(() =>
			storage.synchronizePathsToLocalStorage(store, [["app", "theme"]]),
		).toThrow(
			/@mapsight\/lib-redux: Cannot access local storage without a key/,
		);

		storage.setStorageKey("late-key");
		storage.updateLocalStorageState(["app", "theme"], "dark");
		expect(storage.getLocalStorageState()).toEqual({app: {theme: "dark"}});
	});

	it("persists a nested object instead of null on first write to empty storage and merges subsequent writes", () => {
		const backing = createMemoryStorage();
		stubWindowWithStorage(backing);
		const storage = createStorage("mapsight-test");

		expect(storage.getLocalStorageState()).toBeNull();

		storage.updateLocalStorageState(["app", "theme"], "dark");
		expect(backing.getItem("mapsight-test")).toBe(
			JSON.stringify({app: {theme: "dark"}}),
		);
		expect(storage.getLocalStorageState()).toEqual({app: {theme: "dark"}});

		storage.updateLocalStorageState("app.sidebarOpen", true);
		storage.updateLocalStorageState(["user", "locale"], "de");
		expect(storage.getLocalStorageState()).toEqual({
			app: {theme: "dark", sidebarOpen: true},
			user: {locale: "de"},
		});
	});

	it("synchronizes Redux store path updates starting from empty localStorage", () => {
		const backing = createMemoryStorage();
		stubWindowWithStorage(backing);
		const storage = createStorage("mapsight-sync");

		const store = configureStore({
			reducer: (
				state: {app: {sidebar: boolean; count: number}} = {
					app: {sidebar: false, count: 0},
				},
				action: {type: string; value?: boolean},
			) => {
				if (action.type === "SET_SIDEBAR") {
					return {
						...state,
						app: {...state.app, sidebar: Boolean(action.value)},
					};
				}
				return state;
			},
		});

		storage.synchronizePathsToLocalStorage(store, [["app", "sidebar"]]);
		store.dispatch({type: "SET_SIDEBAR", value: true});

		expect(storage.getLocalStorageState()).toEqual({app: {sidebar: true}});

		store.dispatch({type: "SET_SIDEBAR", value: false});
		expect(storage.getLocalStorageState()).toEqual({app: {sidebar: false}});
	});

	it("returns null for corrupt JSON and recovers cleanly on the next write", () => {
		const backing = createMemoryStorage();
		backing.setItem("corrupt-key", "{not valid json");
		stubWindowWithStorage(backing);
		const storage = createStorage("corrupt-key");

		expect(storage.getLocalStorageState()).toBeNull();

		storage.updateLocalStorageState(["app", "recovered"], true);
		expect(storage.getLocalStorageState()).toEqual({
			app: {recovered: true},
		});
	});

	it("replaces stored primitives or arrays with an object when updating a path", () => {
		const backing = createMemoryStorage();
		stubWindowWithStorage(backing);
		const storage = createStorage("primitive-key");

		for (const raw of ["null", "42", '"hello"', "[1, 2, 3]"]) {
			backing.setItem("primitive-key", raw);
			storage.updateLocalStorageState(["app", "ok"], true);
			expect(storage.getLocalStorageState()).toEqual({app: {ok: true}});
		}
	});

	it("safely returns null and no-ops during SSR when window is undefined", () => {
		vi.stubGlobal("window", undefined);
		const storage = createStorage("ssr-key");
		const store = configureStore({
			reducer: (
				state: {app: {flag: boolean}} = {app: {flag: false}},
				action: {type: string},
			) =>
				action.type === "TOGGLE"
					? {app: {flag: !state.app.flag}}
					: state,
		});

		expect(storage.getLocalStorageState()).toBeNull();
		expect(() => storage.setLocalStorageState({a: 1})).not.toThrow();
		expect(() =>
			storage.updateLocalStorageState(["app", "flag"], true),
		).not.toThrow();
		expect(() =>
			storage.synchronizePathsToLocalStorage(store, [["app", "flag"]]),
		).not.toThrow();
		expect(() => store.dispatch({type: "TOGGLE"})).not.toThrow();
	});

	it("handles SecurityError on window.localStorage getter and QuotaExceededError on setItem cleanly", () => {
		const lockedWindow = {};
		Object.defineProperty(lockedWindow, "localStorage", {
			get() {
				throw new DOMException("Storage disabled", "SecurityError");
			},
		});
		vi.stubGlobal("window", lockedWindow);

		const storage = createStorage("locked-key");
		const store = configureStore({
			reducer: (state: {app: {v: number}} = {app: {v: 1}}) => state,
		});

		expect(storage.getLocalStorageState()).toBeNull();
		expect(() => storage.setLocalStorageState({a: 1})).not.toThrow();
		expect(() => storage.updateLocalStorageState(["a"], 1)).not.toThrow();
		expect(() =>
			storage.synchronizePathsToLocalStorage(store, [["app", "v"]]),
		).not.toThrow();

		// Also verify getItem / setItem throwing (e.g. QuotaExceededError).
		const throwingStorage: MockStorage = {
			...createMemoryStorage(),
			getItem() {
				throw new DOMException("Denied", "SecurityError");
			},
			setItem() {
				throw new DOMException("Quota exceeded", "QuotaExceededError");
			},
		};
		stubWindowWithStorage(throwingStorage);

		expect(storage.getLocalStorageState()).toBeNull();
		expect(() => storage.setLocalStorageState({a: 1})).not.toThrow();
		expect(() => storage.updateLocalStorageState(["a"], 1)).not.toThrow();
	});

	it("skips writing in updateLocalStorageState when getItem throws so existing persisted data is not overwritten", () => {
		const backing = createMemoryStorage();
		backing.setItem("transient-key", JSON.stringify({theme: "dark"}));

		let shouldFailRead = true;
		const setItemSpy = vi.fn((key: string, value: string) => {
			backing.setItem(key, value);
		});
		const flakyStorage: MockStorage = {
			...backing,
			getItem(key: string) {
				if (shouldFailRead) {
					throw new DOMException(
						"Transient read failure",
						"SecurityError",
					);
				}
				return backing.getItem(key);
			},
			setItem: setItemSpy,
		};
		stubWindowWithStorage(flakyStorage);

		const storage = createStorage("transient-key");
		storage.updateLocalStorageState(["locale"], "de");

		expect(setItemSpy).not.toHaveBeenCalled();

		// Once reads succeed again, previously persisted data is still intact.
		shouldFailRead = false;
		expect(storage.getLocalStorageState()).toEqual({theme: "dark"});

		storage.updateLocalStorageState(["locale"], "de");
		expect(setItemSpy).toHaveBeenCalledTimes(1);
		expect(storage.getLocalStorageState()).toEqual({
			theme: "dark",
			locale: "de",
		});
	});
});
