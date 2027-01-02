import {describe, expect, it} from "vitest";

import {createMemoryFeatureSourceCache} from "./memory-cache";
import {singleFlightIfShareable} from "./single-flight";

describe("singleFlightIfShareable", () => {
	it("shares a shareable result with waiters", async () => {
		const cache = createMemoryFeatureSourceCache();
		let resolveLoad!: (value: {value: string; share: boolean}) => void;
		let loads = 0;
		const first = singleFlightIfShareable(cache, "k", () => {
			loads += 1;
			return new Promise<{value: string; share: boolean}>((resolve) => {
				resolveLoad = resolve;
			});
		});
		const second = singleFlightIfShareable(cache, "k", () => {
			loads += 1;
			return Promise.resolve({value: "waiter", share: true});
		});
		resolveLoad({value: "leader", share: true});
		await expect(Promise.all([first, second])).resolves.toEqual([
			"leader",
			"leader",
		]);
		expect(loads).toBe(1);
	});

	it("does not give waiters an unshareable result", async () => {
		const cache = createMemoryFeatureSourceCache();
		let resolveLoad!: (value: {value: string; share: boolean}) => void;
		let loads = 0;
		const first = singleFlightIfShareable(cache, "k", () => {
			loads += 1;
			return new Promise<{value: string; share: boolean}>((resolve) => {
				resolveLoad = resolve;
			});
		});
		const second = singleFlightIfShareable(cache, "k", () => {
			loads += 1;
			return Promise.resolve({value: "waiter-own", share: false});
		});
		resolveLoad({value: "leader-private", share: false});
		await expect(first).resolves.toBe("leader-private");
		await expect(second).resolves.toBe("waiter-own");
		expect(loads).toBe(2);
	});

	it("does not join flights that use a different shared policy", async () => {
		const cache = createMemoryFeatureSourceCache();
		let resolvePrivate!: (value: {value: string; share: boolean}) => void;
		let loads = 0;
		const privateFlight = singleFlightIfShareable(
			cache,
			"k",
			() => {
				loads += 1;
				return new Promise<{value: string; share: boolean}>(
					(resolve) => {
						resolvePrivate = resolve;
					},
				);
			},
			false,
		);
		const sharedFlight = singleFlightIfShareable(
			cache,
			"k",
			() => {
				loads += 1;
				return Promise.resolve({value: "shared-own", share: false});
			},
			true,
		);
		resolvePrivate({value: "private-body", share: true});
		await expect(privateFlight).resolves.toBe("private-body");
		await expect(sharedFlight).resolves.toBe("shared-own");
		expect(loads).toBe(2);
	});

	it("joins flights that resolve to the same TTL policy", async () => {
		const cache = createMemoryFeatureSourceCache();
		let resolveLoad!: (value: {value: string; share: boolean}) => void;
		let loads = 0;
		const first = singleFlightIfShareable(
			cache,
			"k",
			() => {
				loads += 1;
				return new Promise<{value: string; share: boolean}>(
					(resolve) => {
						resolveLoad = resolve;
					},
				);
			},
			false,
		);
		const second = singleFlightIfShareable(
			cache,
			"k",
			() => {
				loads += 1;
				return Promise.resolve({value: "waiter", share: true});
			},
			false,
			{minMs: 10_000},
		);
		resolveLoad({value: "leader", share: true});
		await expect(Promise.all([first, second])).resolves.toEqual([
			"leader",
			"leader",
		]);
		expect(loads).toBe(1);
	});

	it("does not join flights that use a different TTL policy", async () => {
		const cache = createMemoryFeatureSourceCache();
		let resolveLoose!: (value: {value: string; share: boolean}) => void;
		let loads = 0;
		const loose = singleFlightIfShareable(
			cache,
			"k",
			() => {
				loads += 1;
				return new Promise<{value: string; share: boolean}>(
					(resolve) => {
						resolveLoose = resolve;
					},
				);
			},
			false,
			{minMs: 10_000},
		);
		const strict = singleFlightIfShareable(
			cache,
			"k",
			() => {
				loads += 1;
				return Promise.resolve({value: "strict-own", share: true});
			},
			false,
			{minMs: 60_000},
		);
		resolveLoose({value: "loose-body", share: true});
		await expect(loose).resolves.toBe("loose-body");
		await expect(strict).resolves.toBe("strict-own");
		expect(loads).toBe(2);
	});

	it("isolates per-waiter AbortSignal cancellation and aborts the flight only when all waiters abort", async () => {
		const cache = createMemoryFeatureSourceCache();
		let observedSignal: AbortSignal | undefined;
		let resolveLoad!: (value: {value: string; share: boolean}) => void;
		const leaderCtrl = new AbortController();
		const waiterCtrl = new AbortController();

		const first = singleFlightIfShareable(
			cache,
			"abort-partial",
			(flightSignal) => {
				observedSignal = flightSignal;
				return new Promise<{value: string; share: boolean}>(
					(resolve) => {
						resolveLoad = resolve;
					},
				);
			},
			false,
			undefined,
			{signal: leaderCtrl.signal},
		);
		const second = singleFlightIfShareable(
			cache,
			"abort-partial",
			() => Promise.resolve({value: "unused", share: true}),
			false,
			undefined,
			{signal: waiterCtrl.signal},
		);

		leaderCtrl.abort();
		await expect(first).rejects.toMatchObject({name: "AbortError"});
		expect(observedSignal?.aborted).toBe(false);

		resolveLoad({value: "shared-ok", share: true});
		await expect(second).resolves.toBe("shared-ok");

		// When all waiters abort, the underlying flight signal IS aborted.
		let allAbortSignal: AbortSignal | undefined;
		const c1 = new AbortController();
		const c2 = new AbortController();
		const p1 = singleFlightIfShareable(
			cache,
			"abort-all",
			(flightSignal) => {
				allAbortSignal = flightSignal;
				return new Promise<{value: string; share: boolean}>(
					() => undefined,
				);
			},
			false,
			undefined,
			{signal: c1.signal},
		);
		const p2 = singleFlightIfShareable(
			cache,
			"abort-all",
			() => Promise.resolve({value: "unused", share: true}),
			false,
			undefined,
			{signal: c2.signal},
		);

		c1.abort();
		await expect(p1).rejects.toMatchObject({name: "AbortError"});
		expect(allAbortSignal?.aborted).toBe(false);

		c2.abort();
		await expect(p2).rejects.toMatchObject({name: "AbortError"});
		expect(allAbortSignal?.aborted).toBe(true);
	});
});
