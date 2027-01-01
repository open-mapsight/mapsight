import {brotliCompressSync, deflateSync, gzipSync} from "node:zlib";

import {describe, expect, it, vi} from "vitest";

import {LoadError, isPublicAddress, load} from "./load.ts";
import {serve} from "./test-fixtures/server.ts";

const local = {allowPrivate: true};

describe("private addresses", () => {
	it.each([
		"0.0.0.0",
		"10.1.2.3",
		"100.64.0.1",
		"127.0.0.1",
		"169.254.169.254",
		"172.31.255.255",
		"192.168.1.1",
		"224.0.0.1",
		"255.255.255.255",
		"::",
		"::1",
		"::ffff:127.0.0.1",
		"64:ff9b::7f00:1",
		"2002:7f00:1::",
		"fd12:3456::1",
		"fe80::1",
		"ff02::1",
		"not an address",
	])("counts %s as not public", (address) => {
		expect(isPublicAddress(address)).toBe(false);
	});

	it.each(["1.1.1.1", "172.32.0.1", "193.0.0.1", "2606:4700::1111"])(
		"counts %s as public",
		(address) => {
			expect(isPublicAddress(address)).toBe(true);
		},
	);

	it.each([
		"http://127.0.0.1/",
		"http://localhost/",
		"http://[::1]/",
		"http://[::ffff:10.0.0.1]/",
		// Other ways to write 127.0.0.1
		"http://127.1/",
		"http://0x7f000001/",
		"http://2130706433/",
	])("does not load %s", async (address) => {
		await expect(load(new URL(address))).rejects.toThrow(
			/is an address in a private network/,
		);
	});
});

describe("loading", () => {
	it("returns status, headers and content", async () => {
		const base = await serve({
			"/": ({"user-agent": agent, origin}) => ({
				status: 404,
				headers: {"x-test": "yes"},
				body: `${agent} ${origin}`,
			}),
		});
		const {url, status, headers, body} = await load(new URL(base), {
			...local,
			origin: "https://www.example.com",
		});
		expect(url.href).toBe(`${base}/`);
		expect(status).toBe(404);
		expect(headers["x-test"]).toBe("yes");
		expect(body.toString()).toMatch(
			/^mapsight-verify\/\d\S* \(\+https:\/\/github\.com\/open-mapsight\/mapsight\) https:\/\/www\.example\.com$/,
		);
	});

	it.each([
		["gzip", gzipSync],
		["br", brotliCompressSync],
		["deflate", deflateSync],
	])("reads %s, even though it asks for none", async (encoding, compress) => {
		const base = await serve({
			"/": {
				headers: {"content-encoding": encoding},
				body: compress("Straße"),
			},
		});
		const {body} = await load(new URL(base), local);
		expect(body.toString()).toBe("Straße");
	});

	it("follows redirects", async () => {
		const base = await serve({
			"/a": {status: 301, headers: {location: "b"}},
			"/b": {status: 302, headers: {location: "/c/"}},
			"/c/": "here",
		});
		const {url, body} = await load(new URL(`${base}/a`), local);
		expect(url.href).toBe(`${base}/c/`);
		expect(body.toString()).toBe("here");
	});
});

describe("errors", () => {
	it("gives up after five redirects", async () => {
		let requests = 0;
		const base = await serve({
			"/": () => {
				requests++;
				return {status: 302, headers: {location: "/"}};
			},
		});
		await expect(load(new URL(base), local)).rejects.toThrow(
			/redirects too often/,
		);
		expect(requests).toBe(6);
	});

	it.each([
		[
			"a redirect to a file",
			{status: 302, headers: {location: "file:///etc/passwd"}},
			/Only http and https addresses/,
		],
		[
			"a file that gets too large when it is unpacked",
			{
				headers: {"content-encoding": "gzip"},
				body: gzipSync(Buffer.alloc(10_000_001)),
			},
			/is larger than 10 MB/,
		],
		[
			"a broken file",
			{headers: {"content-encoding": "gzip"}, body: "not gzip"},
			/Could not load http:\/\/127\.0\.0\.1:\d+\/: incorrect header/,
		],
		[
			"an unknown compression",
			{headers: {"content-encoding": "zstd"}, body: "?"},
			/unknown compression/,
		],
	])("reports %s", async (_, answer, message) => {
		const base = await serve({"/": answer});
		const loading = load(new URL(base), local);
		await expect(loading).rejects.toThrow(LoadError);
		await expect(loading).rejects.toThrow(message);
	});

	it("reports a server that does not answer", async () => {
		const base = await serve({});
		const {port} = new URL(base);
		vi.spyOn(AbortSignal, "timeout").mockReturnValueOnce(
			AbortSignal.abort(),
		);
		await expect(load(new URL(base), local)).rejects.toThrow(
			`Could not load http://127.0.0.1:${port}/: no complete answer within 15 seconds`,
		);
	});

	it("reports a refused connection", async () => {
		await expect(
			load(new URL("http://127.0.0.1:1/"), local),
		).rejects.toThrow(
			/Could not load http:\/\/127\.0\.0\.1:1\/: connect ECONNREFUSED/,
		);
	});
});
