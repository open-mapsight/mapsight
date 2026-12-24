import assert from "node:assert/strict";
import {afterEach, describe, it} from "node:test";

import React, {StrictMode, act} from "react";
import {createRoot} from "react-dom/client";
import {renderToStaticMarkup} from "react-dom/server";

import useLocalStorage from "./useLocalStorage.ts";

class MemoryStorage {
	private data = new Map<string, string>();
	public setItemCalls: Array<{key: string; value: string}> = [];
	public throwOnSetItem = false;

	get length(): number {
		return this.data.size;
	}

	clear(): void {
		this.data.clear();
	}

	getItem(key: string): string | null {
		return this.data.has(key) ? (this.data.get(key) ?? null) : null;
	}

	key(index: number): string | null {
		return [...this.data.keys()][index] ?? null;
	}

	removeItem(key: string): void {
		this.data.delete(key);
	}

	setItem(key: string, value: string): void {
		this.setItemCalls.push({key, value: String(value)});
		if (this.throwOnSetItem) {
			throw new DOMException(
				"The quota has been exceeded.",
				"QuotaExceededError",
			);
		}
		this.data.set(key, String(value));
	}
}

function createMinimalDomContainer(): Element {
	const mockView = {
		HTMLIFrameElement: class {},
	};
	const ownerDocument = {
		defaultView: mockView,
		activeElement: null,
		createElement: () => ({}),
		addEventListener: () => {},
		removeEventListener: () => {},
	};

	return {
		nodeType: 1,
		tagName: "DIV",
		nodeName: "DIV",
		ownerDocument,
		addEventListener: () => {},
		removeEventListener: () => {},
		appendChild: () => {},
		removeChild: () => {},
		insertBefore: () => {},
		firstChild: null,
		lastChild: null,
		childNodes: [],
	} as unknown as Element;
}

describe("useLocalStorage", () => {
	const originalWindowDescriptor = Object.getOwnPropertyDescriptor(
		globalThis,
		"window",
	);
	const originalActFlag = (globalThis as {IS_REACT_ACT_ENVIRONMENT?: boolean})
		.IS_REACT_ACT_ENVIRONMENT;

	function setGlobalWindow(value: unknown) {
		Object.defineProperty(globalThis, "window", {
			value,
			configurable: true,
			writable: true,
		});
	}

	afterEach(() => {
		(
			globalThis as {IS_REACT_ACT_ENVIRONMENT?: boolean}
		).IS_REACT_ACT_ENVIRONMENT = originalActFlag;

		if (originalWindowDescriptor) {
			Object.defineProperty(
				globalThis,
				"window",
				originalWindowDescriptor,
			);
		} else {
			Reflect.deleteProperty(globalThis, "window");
		}
	});

	function mountHook<T>(
		initialKey: string,
		initialValue: T,
		{strictMode = false}: {strictMode?: boolean} = {},
	) {
		(
			globalThis as {IS_REACT_ACT_ENVIRONMENT?: boolean}
		).IS_REACT_ACT_ENVIRONMENT = true;

		let latest!: [T, (value: T | ((val: T) => T)) => void];

		function Probe({
			storageKey,
			fallback,
		}: {
			storageKey: string;
			fallback: T;
		}) {
			latest = useLocalStorage<T>(storageKey, fallback);
			return null;
		}

		const renderElement = (storageKey: string, fallback: T) => {
			const element = React.createElement(Probe, {storageKey, fallback});
			return strictMode
				? React.createElement(StrictMode, null, element)
				: element;
		};

		const container = createMinimalDomContainer();
		const root = createRoot(container);

		act(() => {
			root.render(renderElement(initialKey, initialValue));
		});

		return {
			get value() {
				return latest[0];
			},
			get setter() {
				return latest[1];
			},
			setValue(next: T | ((val: T) => T)) {
				act(() => {
					latest[1](next);
				});
			},
			rerender(nextKey: string, nextFallback: T = initialValue) {
				act(() => {
					root.render(renderElement(nextKey, nextFallback));
				});
			},
			unmount() {
				act(() => {
					root.unmount();
				});
			},
		};
	}

	it("reads existing values, falls back to initialValue, and persists updates", () => {
		const storage = new MemoryStorage();
		storage.setItem("pref", JSON.stringify("stored"));
		setGlobalWindow({localStorage: storage});

		const hook = mountHook("pref", "default");
		assert.equal(hook.value, "stored");

		hook.setValue("updated");
		assert.equal(hook.value, "updated");
		assert.equal(storage.getItem("pref"), JSON.stringify("updated"));

		hook.setValue((prev) => `${prev}-2`);
		assert.equal(hook.value, "updated-2");
		assert.equal(storage.getItem("pref"), JSON.stringify("updated-2"));

		hook.unmount();
	});

	it("reloads stored value when the key prop changes dynamically", () => {
		const storage = new MemoryStorage();
		storage.setItem("key-a", JSON.stringify("alpha"));
		storage.setItem("key-b", JSON.stringify("beta"));
		setGlobalWindow({localStorage: storage});

		const hook = mountHook("key-a", "fallback");
		assert.equal(hook.value, "alpha");

		// Switch to another populated key
		hook.rerender("key-b", "fallback");
		assert.equal(hook.value, "beta");

		// Updating the new key must not overwrite the old key
		hook.setValue("beta-updated");
		assert.equal(hook.value, "beta-updated");
		assert.equal(storage.getItem("key-a"), JSON.stringify("alpha"));
		assert.equal(storage.getItem("key-b"), JSON.stringify("beta-updated"));

		// Switch to an unpopulated key -> falls back to initialValue
		hook.rerender("key-c", "fresh-default");
		assert.equal(hook.value, "fresh-default");

		hook.unmount();
	});

	it("handles corrupt JSON without throwing and recovers on write", () => {
		const storage = new MemoryStorage();
		storage.setItem("corrupt", "{not-valid-json");
		setGlobalWindow({localStorage: storage});

		const hook = mountHook("corrupt", "safe-default");
		assert.equal(hook.value, "safe-default");

		hook.setValue("recovered");
		assert.equal(hook.value, "recovered");
		assert.equal(storage.getItem("corrupt"), JSON.stringify("recovered"));

		hook.unmount();
	});

	it("handles SecurityError / unavailable localStorage safely", () => {
		setGlobalWindow({
			get localStorage(): never {
				throw new DOMException(
					"Access to localStorage is denied",
					"SecurityError",
				);
			},
		});

		const hook = mountHook("blocked", "fallback-value");
		assert.equal(hook.value, "fallback-value");

		// State still updates in memory without throwing
		hook.setValue("in-memory");
		assert.equal(hook.value, "in-memory");

		hook.unmount();
	});

	it("falls back to initialValue safely when window is undefined (SSR)", () => {
		Reflect.deleteProperty(globalThis, "window");

		function SsrProbe() {
			const [value] = useLocalStorage("ssr-key", "ssr-default");
			return React.createElement("span", null, value);
		}

		const html = renderToStaticMarkup(React.createElement(SsrProbe));
		assert.equal(html, "<span>ssr-default</span>");
	});

	it("does not double-apply functional updates or double-write storage under React StrictMode", () => {
		const storage = new MemoryStorage();
		storage.setItem("count", JSON.stringify(10));
		storage.setItemCalls = [];
		setGlobalWindow({localStorage: storage});

		const hook = mountHook("count", 0, {strictMode: true});
		assert.equal(hook.value, 10);

		let updaterInvocations = 0;
		hook.setValue((prev) => {
			updaterInvocations += 1;
			return prev + 1;
		});

		assert.equal(updaterInvocations, 1);
		assert.equal(hook.value, 11);
		assert.equal(storage.getItem("count"), "11");
		assert.deepEqual(storage.setItemCalls, [{key: "count", value: "11"}]);

		// Sequential functional updates in a single batch still chain cleanly
		act(() => {
			hook.setter((prev) => prev + 1);
			hook.setter((prev) => prev + 1);
		});
		assert.equal(hook.value, 13);
		assert.equal(storage.getItem("count"), "13");

		hook.unmount();
	});

	it("ignores a retained setter from key A after switching to key B, including under quota failure", () => {
		const storage = new MemoryStorage();
		storage.setItem("key-a", JSON.stringify("alpha"));
		storage.setItemCalls = [];
		setGlobalWindow({localStorage: storage});

		const hook = mountHook("key-a", "fallback-a");
		assert.equal(hook.value, "alpha");
		const retainedSetA = hook.setter;

		// Switch to key B (absent in storage -> uses fallback-b)
		hook.rerender("key-b", "fallback-b");
		assert.equal(hook.value, "fallback-b");

		// Simulate quota failure while updating key B in memory
		storage.throwOnSetItem = true;
		hook.setValue("in-memory-b");
		assert.equal(hook.value, "in-memory-b");
		storage.setItemCalls = [];

		// Invoking the stale retained setter from key A must NOT corrupt key B's
		// in-memory state, must NOT call functional updater with key B's value/fallback,
		// and must NOT write to storage.
		let staleUpdaterCalled = false;
		act(() => {
			retainedSetA("stale-a");
			retainedSetA((prev) => {
				staleUpdaterCalled = true;
				return `${prev}-mutated`;
			});
		});

		assert.equal(staleUpdaterCalled, false);
		assert.equal(hook.value, "in-memory-b");
		assert.equal(storage.setItemCalls.length, 0);
		assert.equal(storage.getItem("key-a"), JSON.stringify("alpha"));
		assert.equal(storage.getItem("key-b"), null);

		// Even after quota recovers, stale retained setter from key A stays inert
		storage.throwOnSetItem = false;
		act(() => {
			retainedSetA("still-stale-a");
		});
		assert.equal(hook.value, "in-memory-b");
		assert.equal(storage.setItemCalls.length, 0);
		assert.equal(storage.getItem("key-a"), JSON.stringify("alpha"));

		hook.unmount();
	});
});
