import {readFileSync} from "node:fs";

import {afterEach, expect, it, vi} from "vitest";

import {isDevelopment} from "./isDevelopment";

afterEach(() => {
	vi.unstubAllEnvs();
	vi.unstubAllGlobals();
});

it("is true for NODE_ENV=development only", () => {
	vi.stubEnv("NODE_ENV", "development");
	expect(isDevelopment()).toBe(true);
	vi.stubEnv("NODE_ENV", "production");
	expect(isDevelopment()).toBe(false);
});

it("is false in browsers without a process object", () => {
	vi.stubGlobal("process", undefined);
	expect(isDevelopment()).toBe(false);
});

it("contains no import.meta, which Hermes cannot parse", () => {
	const source = readFileSync(
		new URL("./isDevelopment.ts", import.meta.url),
		"utf8",
	);
	expect(source.replace(/\/\*\*.*?\*\//gs, "")).not.toContain("import.meta");
});
