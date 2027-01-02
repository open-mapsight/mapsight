import {afterEach, expect, it, vi} from "vitest";

import {createLazyModule} from "./lazy-module";

afterEach(() => vi.restoreAllMocks());

it("loads the code once and then has it at once", async () => {
	const importCode = vi.fn(() => Promise.resolve("code"));
	const lazyModule = createLazyModule("test code", importCode);
	const listener = vi.fn();
	lazyModule.subscribe(listener);
	expect(importCode).not.toHaveBeenCalled();
	expect(lazyModule.get()).toBeUndefined();

	await expect(
		Promise.all([lazyModule.load(), lazyModule.load()]),
	).resolves.toEqual(["code", "code"]);
	await lazyModule.load();

	expect(importCode).toHaveBeenCalledOnce();
	expect(listener).toHaveBeenCalledOnce();
	expect(lazyModule.get()).toBe("code");
});

it("logs a failure once, does not reject, and tries again", async () => {
	const log = vi.spyOn(console, "error").mockImplementation(() => {});
	const importCode = vi
		.fn<() => Promise<string>>()
		.mockRejectedValue(new TypeError("Failed to fetch"));
	const lazyModule = createLazyModule("test code", importCode);

	await expect(lazyModule.load()).resolves.toBeUndefined();
	await expect(lazyModule.load()).resolves.toBeUndefined();
	expect(lazyModule.hasFailed()).toBe(true);
	expect(log).toHaveBeenCalledOnce();
	expect(log).toHaveBeenCalledWith(
		"mapsight ui: could not load the test code",
		expect.any(TypeError),
	);

	importCode.mockResolvedValue("code");
	await expect(lazyModule.load()).resolves.toBe("code");
	expect(lazyModule.hasFailed()).toBe(false);
	expect(importCode).toHaveBeenCalledTimes(3);
});

it("takes an import without a result as a failure", async () => {
	const log = vi.spyOn(console, "error").mockImplementation(() => {});
	const importCode = vi
		.fn<() => Promise<string | undefined>>()
		.mockResolvedValueOnce(undefined)
		.mockResolvedValue("code");
	const lazyModule = createLazyModule("test code", importCode);

	await expect(lazyModule.load()).resolves.toBeUndefined();
	expect(lazyModule.hasFailed()).toBe(true);
	expect(log).toHaveBeenCalledOnce();

	await expect(lazyModule.load()).resolves.toBe("code");
	expect(lazyModule.hasFailed()).toBe(false);
});
