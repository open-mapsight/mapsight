import {afterEach, describe, expect, it, vi} from "vitest";

// `hasGeolocationSupport` is evaluated at import time.
async function loadHasGeolocationSupport() {
	vi.resetModules();
	const {hasGeolocationSupport} = await import("./index");
	return hasGeolocationSupport;
}

describe("hasGeolocationSupport", () => {
	afterEach(() => {
		vi.unstubAllGlobals();
		vi.resetModules();
	});

	it("is false without navigator.geolocation", async () => {
		vi.stubGlobal("navigator", {});
		expect(await loadHasGeolocationSupport()).toBe(false);
	});

	it("is false on an insecure page origin", async () => {
		vi.stubGlobal("navigator", {geolocation: {}});
		vi.stubGlobal("location", {protocol: "http:", hostname: "example.org"});
		expect(await loadHasGeolocationSupport()).toBe(false);
	});

	it("is true on a secure page origin", async () => {
		vi.stubGlobal("navigator", {geolocation: {}});
		vi.stubGlobal("location", {
			protocol: "https:",
			hostname: "example.org",
		});
		expect(await loadHasGeolocationSupport()).toBe(true);
	});

	it("is true in runtimes without a page location", async () => {
		vi.stubGlobal("navigator", {geolocation: {}});
		vi.stubGlobal("location", undefined);
		expect(await loadHasGeolocationSupport()).toBe(true);
	});
});
