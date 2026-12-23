import {afterEach, describe, expect, it, vi} from "vitest";

import {
	httpOriginHostsFromEnv,
	installEnvHttpProxyDispatcher,
	installHttpsOriginRewrite,
	proxyUrlFromEnv,
	redactProxyUrl,
	rewriteHttpsToHttpOrigin,
	uninstallHttpsOriginRewrite,
} from "./proxy.ts";

describe("proxyUrlFromEnv", () => {
	it("prefers HTTPS_PROXY then HTTP_PROXY", () => {
		expect(
			proxyUrlFromEnv({
				HTTPS_PROXY: "http://proxy.example:8080/",
				HTTP_PROXY: "http://other.example:8080/",
			}),
		).toBe("http://proxy.example:8080/");
		expect(
			proxyUrlFromEnv({http_proxy: "http://legacy.example:8080/"}),
		).toBe("http://legacy.example:8080/");
		expect(proxyUrlFromEnv({HTTP_PROXY: "  "})).toBeUndefined();
		expect(proxyUrlFromEnv({})).toBeUndefined();
	});
});

describe("redactProxyUrl", () => {
	it.each([
		["http://proxy.example:8080/", "http://proxy.example:8080"],
		["http://user:secret@proxy.example:8080", "http://proxy.example:8080"],
		[
			"socks5://user:secret@proxy.example:1080",
			"socks5://proxy.example:1080",
		],
		["http://proxy.example/?token=secret", "http://proxy.example"],
		["user:secret@proxy.example:8080", "(set)"],
		["//user:secret@proxy.example", "(set)"],
	])("keeps credentials in %s out of logs", (proxyUrl, expected) => {
		expect(redactProxyUrl(proxyUrl)).toBe(expected);
	});
});

describe("rewriteHttpsToHttpOrigin", () => {
	it("only rewrites listed https hosts", () => {
		const hosts = ["maps.example.test"];
		expect(
			rewriteHttpsToHttpOrigin(
				"https://maps.example.test/geojson/sights.geojson",
				hosts,
			),
		).toBe("http://maps.example.test/geojson/sights.geojson");
		expect(
			rewriteHttpsToHttpOrigin(
				"https://other.example.test/a.geojson",
				hosts,
			),
		).toBe("https://other.example.test/a.geojson");
		expect(
			rewriteHttpsToHttpOrigin(
				"http://maps.example.test/geojson/sights.geojson",
				hosts,
			),
		).toBe("http://maps.example.test/geojson/sights.geojson");
		expect(rewriteHttpsToHttpOrigin("/geojson/a.geojson", hosts)).toBe(
			"/geojson/a.geojson",
		);
	});
});

describe("httpOriginHostsFromEnv", () => {
	it("splits MAPSIGHT_SSR_HTTP_ORIGINS", () => {
		expect(httpOriginHostsFromEnv({})).toEqual([]);
		expect(
			httpOriginHostsFromEnv({
				MAPSIGHT_SSR_HTTP_ORIGINS: "maps.example.test, Other.EXAMPLE",
			}),
		).toEqual(["maps.example.test", "other.example"]);
	});
});

describe("installEnvHttpProxyDispatcher", () => {
	it("is a no-op without proxy env", () => {
		expect(installEnvHttpProxyDispatcher({})).toBeUndefined();
	});
});

describe("installHttpsOriginRewrite", () => {
	const originalGlobalFetch = globalThis.fetch;

	afterEach(() => {
		uninstallHttpsOriginRewrite();
		globalThis.fetch = originalGlobalFetch;
	});

	it("rewrites configured https origins for string, URL, and Request inputs", async () => {
		const seen: string[] = [];
		const baseFetch = vi.fn<typeof fetch>((input) => {
			if (typeof input === "string") {
				seen.push(input);
			} else if (input instanceof URL) {
				seen.push(input.href);
			} else {
				seen.push(input.url);
			}
			return Promise.resolve(new Response("ok"));
		});
		globalThis.fetch = baseFetch;

		expect(
			installHttpsOriginRewrite({
				MAPSIGHT_SSR_HTTP_ORIGINS: "maps.example.test",
			}),
		).toEqual(["maps.example.test"]);

		await globalThis.fetch("https://maps.example.test/a.geojson");
		await globalThis.fetch(new URL("https://maps.example.test/b.geojson"));
		await globalThis.fetch(
			new Request("https://maps.example.test/c.geojson"),
		);
		await globalThis.fetch("https://other.example.test/d.geojson");

		expect(seen).toEqual([
			"http://maps.example.test/a.geojson",
			"http://maps.example.test/b.geojson",
			"http://maps.example.test/c.geojson",
			"https://other.example.test/d.geojson",
		]);
		expect(baseFetch).toHaveBeenCalledTimes(4);
	});

	it("is idempotent across repeated calls without stacking wrappers", async () => {
		const seen: string[] = [];
		const baseFetch = vi.fn<typeof fetch>((input) => {
			if (typeof input === "string") {
				seen.push(input);
			} else if (input instanceof URL) {
				seen.push(input.href);
			} else {
				seen.push(input.url);
			}
			return Promise.resolve(new Response("ok"));
		});
		globalThis.fetch = baseFetch;

		installHttpsOriginRewrite({
			MAPSIGHT_SSR_HTTP_ORIGINS: "first.example.test",
		});
		const afterFirst = globalThis.fetch;

		// Calling again with identical hosts keeps the same wrapper reference.
		installHttpsOriginRewrite({
			MAPSIGHT_SSR_HTTP_ORIGINS: "FIRST.example.test",
		});
		expect(globalThis.fetch).toBe(afterFirst);

		// Calling again with updated hosts replaces the host list cleanly
		// without keeping the old host active or nesting wrappers.
		installHttpsOriginRewrite({
			MAPSIGHT_SSR_HTTP_ORIGINS: "second.example.test",
		});
		expect(globalThis.fetch).not.toBe(afterFirst);

		await globalThis.fetch("https://first.example.test/a.geojson");
		await globalThis.fetch("https://second.example.test/b.geojson");

		expect(seen).toEqual([
			"https://first.example.test/a.geojson",
			"http://second.example.test/b.geojson",
		]);
		expect(baseFetch).toHaveBeenCalledTimes(2);

		uninstallHttpsOriginRewrite();
		expect(globalThis.fetch).toBe(baseFetch);
	});

	it("restores original fetch when reinstalled with empty hosts or uninstalled", () => {
		const baseFetch = vi.fn<typeof fetch>(() =>
			Promise.resolve(new Response("ok")),
		);
		globalThis.fetch = baseFetch;

		// Safe no-op before installation.
		uninstallHttpsOriginRewrite();
		expect(globalThis.fetch).toBe(baseFetch);

		installHttpsOriginRewrite({
			MAPSIGHT_SSR_HTTP_ORIGINS: "maps.example.test",
		});
		expect(globalThis.fetch).not.toBe(baseFetch);

		expect(installHttpsOriginRewrite({})).toEqual([]);
		expect(globalThis.fetch).toBe(baseFetch);
	});

	it("deactivates prior sidecar wrapper when wrapped externally and reinstalled with new origins", async () => {
		const seen: string[] = [];
		const baseFetch = vi.fn<typeof fetch>((input) => {
			seen.push(
				typeof input === "string"
					? input
					: input instanceof URL
						? input.href
						: input.url,
			);
			return Promise.resolve(new Response("ok"));
		});
		globalThis.fetch = baseFetch;

		installHttpsOriginRewrite({
			MAPSIGHT_SSR_HTTP_ORIGINS: "origin-a.example.test",
		});

		const innerAfterA = globalThis.fetch;
		const externalCalls: string[] = [];
		const externalWrapper = vi.fn<typeof fetch>((input, init) => {
			externalCalls.push(
				typeof input === "string"
					? input
					: input instanceof URL
						? input.href
						: input.url,
			);
			return innerAfterA(input, init);
		});
		globalThis.fetch = externalWrapper;

		installHttpsOriginRewrite({
			MAPSIGHT_SSR_HTTP_ORIGINS: "origin-b.example.test",
		});

		await globalThis.fetch("https://origin-a.example.test/a.geojson");
		await globalThis.fetch("https://origin-b.example.test/b.geojson");

		expect(externalWrapper).toHaveBeenCalledTimes(2);
		expect(externalCalls).toEqual([
			"https://origin-a.example.test/a.geojson",
			"http://origin-b.example.test/b.geojson",
		]);
		expect(seen).toEqual([
			"https://origin-a.example.test/a.geojson",
			"http://origin-b.example.test/b.geojson",
		]);
	});

	it.each([
		["uninstallHttpsOriginRewrite()", () => uninstallHttpsOriginRewrite()],
		[
			"installHttpsOriginRewrite({})",
			() => {
				installHttpsOriginRewrite({});
			},
		],
	])(
		"deactivates prior sidecar wrapper under external wrapper on %s without clobbering it",
		async (_label, deactivate) => {
			const seen: string[] = [];
			const baseFetch = vi.fn<typeof fetch>((input) => {
				seen.push(
					typeof input === "string"
						? input
						: input instanceof URL
							? input.href
							: input.url,
				);
				return Promise.resolve(new Response("ok"));
			});
			globalThis.fetch = baseFetch;

			installHttpsOriginRewrite({
				MAPSIGHT_SSR_HTTP_ORIGINS: "origin-a.example.test",
			});

			const innerAfterA = globalThis.fetch;
			const externalWrapper = vi.fn<typeof fetch>((input, init) =>
				innerAfterA(input, init),
			);
			globalThis.fetch = externalWrapper;

			deactivate();
			expect(globalThis.fetch).toBe(externalWrapper);

			await globalThis.fetch("https://origin-a.example.test/a.geojson");

			expect(externalWrapper).toHaveBeenCalledTimes(1);
			expect(seen).toEqual(["https://origin-a.example.test/a.geojson"]);
		},
	);

	it("preserves an external Proxy around fetch across reinstall and uninstall", async () => {
		const seen: string[] = [];
		const baseFetch = vi.fn<typeof fetch>((input) => {
			seen.push(
				typeof input === "string"
					? input
					: input instanceof URL
						? input.href
						: input.url,
			);
			return Promise.resolve(new Response("ok"));
		});
		globalThis.fetch = baseFetch;

		installHttpsOriginRewrite({
			MAPSIGHT_SSR_HTTP_ORIGINS: "origin-a.example.test",
		});

		const proxyCalls: string[] = [];
		const fetchProxy = new Proxy(globalThis.fetch, {
			apply(target, thisArg, argArray: Parameters<typeof fetch>) {
				const [input] = argArray;
				proxyCalls.push(
					typeof input === "string"
						? input
						: input instanceof URL
							? input.href
							: input.url,
				);
				return Reflect.apply(target, thisArg, argArray);
			},
		});
		globalThis.fetch = fetchProxy;

		installHttpsOriginRewrite({
			MAPSIGHT_SSR_HTTP_ORIGINS: "origin-b.example.test",
		});

		await globalThis.fetch("https://origin-a.example.test/a.geojson");
		await globalThis.fetch("https://origin-b.example.test/b.geojson");

		expect(proxyCalls).toEqual([
			"https://origin-a.example.test/a.geojson",
			"http://origin-b.example.test/b.geojson",
		]);
		expect(seen).toEqual([
			"https://origin-a.example.test/a.geojson",
			"http://origin-b.example.test/b.geojson",
		]);

		uninstallHttpsOriginRewrite();
		expect(globalThis.fetch).toBe(fetchProxy);

		await globalThis.fetch("https://origin-a.example.test/c.geojson");
		expect(proxyCalls).toHaveLength(3);
		expect(seen).toEqual([
			"https://origin-a.example.test/a.geojson",
			"http://origin-b.example.test/b.geojson",
			"https://origin-a.example.test/c.geojson",
		]);
	});
});
