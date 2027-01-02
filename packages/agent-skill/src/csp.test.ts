import {createHash} from "node:crypto";

import {describe, expect, it} from "vitest";

import {
	type Kind,
	allowsAddress,
	allowsInline,
	decisive,
	integrityHashes,
	noncesOf,
	parseHeader,
	parsePolicy,
} from "./csp.ts";

const PAGE = new URL("https://www.example.com/map/");

function allows(
	source: string,
	address: string,
	{
		page = PAGE,
		kind = "script-src-elem",
		...options
	}: {page?: URL; kind?: Kind; nonce?: string; integrity?: string} = {},
): boolean {
	return allowsAddress(
		parsePolicy(`default-src ${source}`),
		kind,
		new URL(address),
		{page, ...options},
	);
}

describe("parsing", () => {
	it("reads names without regard to case and keeps the first of two equal directives", () => {
		const policy = parsePolicy(
			" Default-Src 'self' ;; IMG-SRC\tdata:  blob: ; img-src * ;",
		);
		expect([...policy]).toEqual([
			["default-src", ["'self'"]],
			["img-src", ["data:", "blob:"]],
		]);
	});

	it("reads several policies from one header", () => {
		expect(parseHeader("default-src 'self', , img-src *")).toHaveLength(2);
		expect(parseHeader("")).toEqual([]);
	});

	it("finds nonces", () => {
		expect(
			noncesOf(
				parsePolicy("script-src 'nonce-abc' 'self' 'NONCE-DeF='"),
				"script-src-elem",
			),
		).toEqual(["abc", "DeF="]);
	});

	it("ignores invalid integrity values", () => {
		expect(
			integrityHashes("sha384-abc= md5-abc sha512-def?option nonsense"),
		).toEqual(["sha384-abc=", "sha512-def"]);
	});
});

describe("fallback directives", () => {
	it.each([
		["script-src-elem", "script-src-elem"],
		["script-src-attr", "script-src"],
		["script-src", "script-src"],
		["style-src-elem", "style-src"],
		["img-src", "default-src"],
		["connect-src", "default-src"],
	] as const)("decides %s with %s", (kind, directive) => {
		const policy = parsePolicy(
			"default-src a; script-src b; script-src-elem c; style-src d",
		);
		expect(decisive(policy, kind)?.directive).toBe(directive);
	});

	it("prefers the directive for elements, also for styles", () => {
		const policy = parsePolicy("style-src a; style-src-elem b");
		expect(decisive(policy, "style-src-elem")?.sources).toEqual(["b"]);
	});

	it("allows everything without a directive", () => {
		const policy = parsePolicy("frame-ancestors 'none'");
		expect(decisive(policy, "img-src")).toBeUndefined();
		expect(
			allowsAddress(policy, "img-src", new URL("blob:https://a.test/1"), {
				page: PAGE,
			}),
		).toBe(true);
		expect(allowsInline(policy, "script-src-elem")).toBe(true);
	});
});

describe("addresses", () => {
	it.each([
		// source, address, allowed
		["'none'", "https://www.example.com/a.js", false],
		["'self'", "https://www.example.com/a.js", true],
		["'self'", "https://www.example.com:8443/a.js", false],
		["'self'", "https://example.com/a.js", false],
		["'self'", "blob:https://www.example.com/1", false],
		["'self'", "data:text/javascript,1", false],
		["*", "http://other.test/a.js", true],
		["*", "https://other.test/a.js", true],
		["*", "blob:https://www.example.com/1", false],
		["*", "data:text/javascript,1", false],
		["blob:", "blob:https://www.example.com/1", true],
		["data:", "data:text/javascript,1", true],
		["https:", "https://other.test/a.js", true],
		["https:", "http://other.test/a.js", false],
		["http:", "https://other.test/a.js", true],
		["cdn.test", "https://cdn.test/a.js", true],
		["cdn.test", "http://cdn.test/a.js", false],
		["http://cdn.test", "https://cdn.test/a.js", true],
		["CDN.test", "https://cdn.test/a.js", true],
		["*.cdn.test", "https://a.b.cdn.test/a.js", true],
		["*.cdn.test", "https://cdn.test/a.js", false],
		["*.cdn.test", "https://evilcdn.test/a.js", false],
		["cdn.test:8443", "https://cdn.test:8443/a.js", true],
		["cdn.test:8443", "https://cdn.test/a.js", false],
		["cdn.test:*", "https://cdn.test:8443/a.js", true],
		["cdn.test", "https://cdn.test:8443/a.js", false],
		["http://cdn.test:80", "https://cdn.test/a.js", true],
		["cdn.test/assets/", "https://cdn.test/assets/chunks/a.js", true],
		["cdn.test/assets", "https://cdn.test/assets/a.js", false],
		["cdn.test/assets/a.js", "https://cdn.test/assets/a.js?v=2", true],
		["cdn.test/assets/a.js", "https://cdn.test/assets/b.js", false],
		["cdn.test/assets/", "https://cdn.test/Assets/a.js", false],
		["cdn.test/a%20b/", "https://cdn.test/a b/c.js", true],
	])("%s and %s: %s", (source, address, allowed) => {
		expect(allows(source, address)).toBe(allowed);
	});

	it("lets a page on http load its own files over https", () => {
		const page = new URL("http://www.example.com/");
		expect(allows("'self'", "https://www.example.com/a.js", {page})).toBe(
			true,
		);
		expect(allows("*", "http://other.test/a.js", {page})).toBe(true);
	});

	it("accepts a matching nonce instead of an address", () => {
		const address = "https://cdn.test/a.js";
		expect(allows("'nonce-abc'", address, {nonce: "abc"})).toBe(true);
		expect(allows("'nonce-abc'", address, {nonce: "ABC"})).toBe(false);
		expect(allows("'nonce-abc'", address, {nonce: ""})).toBe(false);
	});

	it("accepts a script if the policy has all hashes of its integrity attribute", () => {
		const policy = "'sha384-YWJj' 'sha512-ZGVm'";
		const address = "https://cdn.test/a.js";
		expect(allows(policy, address, {integrity: "sha384-YWJj"})).toBe(true);
		expect(
			allows(policy, address, {integrity: "sha384-YWJj sha512-eHl6"}),
		).toBe(false);
		// Only scripts can be allowed this way.
		expect(
			allows(policy, address, {
				kind: "style-src-elem",
				integrity: "sha384-YWJj",
			}),
		).toBe(false);
	});

	it("ignores servers after 'strict-dynamic'", () => {
		const source = "'self' https: 'nonce-abc' 'strict-dynamic'";
		const address = "https://www.example.com/a.js";
		expect(allows(source, address)).toBe(false);
		expect(allows(source, address, {nonce: "abc"})).toBe(true);
		// Images do not know 'strict-dynamic'.
		expect(allows(source, address, {kind: "img-src"})).toBe(true);
	});
});

describe("scripts and styles in the page text", () => {
	// The hash of this text has characters that the URL-safe alphabet replaces.
	const text = "start(1);";
	const hash = createHash("sha256").update(text).digest("base64");

	it.each([
		["'unsafe-inline'", true],
		["'self'", false],
		["'unsafe-inline' 'nonce-abc'", false],
		["'unsafe-inline' 'sha256-YWJj'", false],
		["'unsafe-inline' 'strict-dynamic'", false],
		[`'sha256-${hash}'`, true],
		[`'sha256-${hash.replaceAll("+", "-").replaceAll("/", "_")}'`, true],
	])("%s: %s", (source, allowed) => {
		expect(
			allowsInline(
				parsePolicy(`script-src ${source}`),
				"script-src-elem",
				{text},
			),
		).toBe(allowed);
	});

	it("keeps 'unsafe-inline' for styles next to 'strict-dynamic'", () => {
		expect(
			allowsInline(
				parsePolicy("default-src 'unsafe-inline' 'strict-dynamic'"),
				"style-src-elem",
			),
		).toBe(true);
	});

	it("accepts a matching nonce", () => {
		const policy = parsePolicy("script-src 'nonce-abc'");
		expect(allowsInline(policy, "script-src-elem", {nonce: "abc"})).toBe(
			true,
		);
		expect(allowsInline(policy, "script-src-elem", {nonce: "x"})).toBe(
			false,
		);
	});
});
