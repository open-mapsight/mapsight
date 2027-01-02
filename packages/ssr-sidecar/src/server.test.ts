import {spawn} from "node:child_process";
import {EventEmitter} from "node:events";
import {mkdtemp, readFile, rm, symlink, writeFile} from "node:fs/promises";
import http from "node:http";
import net from "node:net";
import {tmpdir} from "node:os";
import path from "node:path";
import {fileURLToPath, pathToFileURL} from "node:url";

import {afterAll, beforeAll, describe, expect, it, vi} from "vitest";

import {
	type SsrSidecarListen,
	installShutdownHandlers,
	isExecutedAsCli,
	parseRenderTimeoutMs,
	parseSsrPort,
	startSsrSidecar,
} from "./server.ts";
import {extractStateFromFragment} from "./v1.ts";

function closeServer(listen: SsrSidecarListen): Promise<void> {
	return new Promise<void>((resolve, reject) => {
		listen.server.close((error) => {
			if (error) {
				reject(error);
				return;
			}
			resolve();
		});
	});
}

describe("ssr sidecar HTTP contract", () => {
	let listen: SsrSidecarListen;
	let base: string;

	beforeAll(async () => {
		listen = await startSsrSidecar({
			host: "127.0.0.1",
			port: 0,
			modulePath: fileURLToPath(new URL("./render.ts", import.meta.url)),
		});
		base = `http://127.0.0.1:${listen.port}`;
	});

	afterAll(async () => {
		await new Promise<void>((resolve, reject) => {
			listen.server.close((error) => {
				if (error) {
					reject(error);
					return;
				}
				resolve();
			});
		});
	});

	it("serves GET /health", async () => {
		const response = await fetch(`${base}/health`);
		expect(response.status).toBe(200);
		expect(await response.text()).toBe("ok");
	});

	it("renders POST /v1/render", async () => {
		const response = await fetch(`${base}/v1/render`, {
			method: "POST",
			headers: {"Content-Type": "application/json"},
			body: JSON.stringify({
				preset: "test",
				options: {containerId: "mapsight-embed-1"},
			}),
		});
		expect(response.status).toBe(200);
		const payload = (await response.json()) as {
			v: number;
			html: string;
			state: unknown;
			pageMeta: unknown;
		};
		expect(payload.v).toBe(1);
		expect(payload.html).toContain('id="mapsight-embed-1"');
		expect(payload.pageMeta).toBeNull();
		expect(payload.state).toEqual({
			app: {ssr: "stub", preset: "test"},
		});
	});

	it("clears cache keys on POST /purge", async () => {
		const response = await fetch(`${base}/purge`, {
			method: "POST",
			headers: {"Content-Type": "application/json"},
			body: "{}",
		});
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual([]);
	});

	it("does not expose POST /render", async () => {
		const response = await fetch(`${base}/render`, {
			method: "POST",
			headers: {"Content-Type": "application/json"},
			body: JSON.stringify({
				options: {containerId: "mapsight-embed-1"},
			}),
		});
		expect(response.status).toBe(404);
		expect(await response.text()).toBe("not found");
	});

	it("returns 404 for unknown routes", async () => {
		const response = await fetch(`${base}/foo`);
		expect(response.status).toBe(404);
	});

	function postRender(body: string, headers: Record<string, string> = {}) {
		return fetch(`${base}/v1/render`, {
			method: "POST",
			headers: {"Content-Type": "application/json", ...headers},
			body,
		});
	}

	it.each([
		["null", "null"],
		["an array", "[]"],
		["a string", '"render"'],
	])("rejects %s render body with 400", async (_label, body) => {
		const response = await postRender(body, {"X-Request-Id": "req-1"});
		expect(response.status).toBe(400);
		expect(response.headers.get("x-request-id")).toBe("req-1");
		expect(await response.json()).toMatchObject({
			error: {code: "VALIDATION"},
		});
	});

	it.each([
		["a CRLF requestId", {requestId: "req\r\nX-Injected: 1"}],
		["a numeric requestId", {requestId: 42}],
		["an overlong requestId", {requestId: "r".repeat(129)}],
		["an assetVersion with spaces", {assetVersion: "v 1"}],
	])("rejects %s with 400", async (_label, fields) => {
		const response = await postRender(
			JSON.stringify({preset: "test", ...fields}),
		);
		expect(response.status).toBe(400);
		expect(response.headers.get("x-request-id")).toBeNull();
		expect(await response.json()).toMatchObject({
			error: {code: "VALIDATION"},
		});
	});

	it("rejects an X-Request-Id header outside printable ASCII with 400", async () => {
		const response = await postRender(JSON.stringify({preset: "test"}), {
			"X-Request-Id": "req 1",
		});
		expect(response.status).toBe(400);
		expect(response.headers.get("x-request-id")).toBeNull();
	});

	it("echoes a valid body requestId", async () => {
		const response = await postRender(
			JSON.stringify({
				preset: "test",
				requestId: "body-req",
				options: {containerId: "mapsight-embed-1"},
			}),
			{"X-Request-Id": "header-req"},
		);
		expect(response.status).toBe(200);
		expect(response.headers.get("x-request-id")).toBe("body-req");
	});

	it("responds 413 with Connection: close to an oversized body", async () => {
		const response = await new Promise<{
			status: number | undefined;
			connection: string | undefined;
			body: string;
		}>((resolve, reject) => {
			const req = http.request(
				`${base}/v1/render`,
				{method: "POST", headers: {"Content-Type": "application/json"}},
				(res) => {
					let body = "";
					res.setEncoding("utf8");
					res.on("data", (chunk: string) => {
						body += chunk;
					});
					res.on("end", () => {
						resolve({
							status: res.statusCode,
							connection: res.headers.connection,
							body,
						});
					});
				},
			);
			req.on("error", reject);
			req.end(JSON.stringify({padding: "x".repeat(300 * 1024)}));
		});

		expect(response.status).toBe(413);
		expect(response.connection).toBe("close");
		expect(JSON.parse(response.body)).toMatchObject({
			error: {code: "BODY_TOO_LARGE"},
		});
	});
});

describe("ssr sidecar POST /v1/og", () => {
	const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
	let stub: SsrSidecarListen;
	let product: SsrSidecarListen;
	let legacy: SsrSidecarListen;
	let dir: string;

	beforeAll(async () => {
		stub = await startSsrSidecar({
			host: "127.0.0.1",
			port: 0,
			modulePath: fileURLToPath(new URL("./render.ts", import.meta.url)),
		});
		dir = await mkdtemp(path.join(tmpdir(), "mapsight-ssr-og-"));
		const modulePath = path.join(dir, "render.mjs");
		await writeFile(
			modulePath,
			[
				"export function render(body) {",
				'\treturn `<div id="${body.options.containerId}" data-dehydrated-state="{}"></div>`;',
				"}",
				"export function renderOgImage(body) {",
				"\tif (body.options?.requestUrl === '/tokens') return Buffer.from(JSON.stringify({requestId: body.requestId, assetVersion: body.assetVersion}));",
				"\treturn body.options?.requestUrl?.includes('feature=')",
				`\t\t? Buffer.from([${[...png].join(", ")}])`,
				"\t\t: null;",
				"}",
				"",
			].join("\n"),
		);
		product = await startSsrSidecar({
			host: "127.0.0.1",
			port: 0,
			modulePath,
		});
		const legacyPath = path.join(dir, "legacy.mjs");
		await writeFile(
			legacyPath,
			"export function render() { return '<div></div>'; }\n",
		);
		legacy = await startSsrSidecar({
			host: "127.0.0.1",
			port: 0,
			modulePath: legacyPath,
		});
	});

	afterAll(async () => {
		await closeServer(stub);
		await closeServer(product);
		await closeServer(legacy);
		await rm(dir, {recursive: true, force: true});
	});

	function post(
		listen: SsrSidecarListen,
		body: string,
		headers: Record<string, string> = {},
	) {
		return fetch(`http://127.0.0.1:${listen.port}/v1/og`, {
			method: "POST",
			headers: {"Content-Type": "application/json", ...headers},
			body,
		});
	}

	it("answers NOT_FOUND when the module has no card", async () => {
		const response = await post(
			stub,
			JSON.stringify({
				preset: "test",
				options: {
					containerId: "mapsight-embed-1",
					requestUrl: "/plan?feature=poi-1",
				},
			}),
			{"X-Request-Id": "og-1"},
		);
		expect(response.status).toBe(404);
		expect(response.headers.get("x-request-id")).toBe("og-1");
		expect(await response.json()).toEqual({
			v: 1,
			error: {code: "NOT_FOUND", message: "no og image for this request"},
		});
	});

	it("keeps older product modules without an OG renderer supported", async () => {
		const response = await post(
			legacy,
			JSON.stringify({requestId: "body-request"}),
		);
		expect(response.status).toBe(404);
		expect(response.headers.get("x-request-id")).toBe("body-request");
		expect(await response.json()).toMatchObject({
			error: {
				code: "NOT_FOUND",
				message: "module has no renderOgImage()",
			},
		});
	});

	it("rejects oversized OG bodies and closes the connection", async () => {
		const response = await post(
			product,
			JSON.stringify({padding: "x".repeat(300 * 1024)}),
		);
		expect(response.status).toBe(413);
		expect(response.headers.get("connection")).toBe("close");
		expect(await response.json()).toMatchObject({
			error: {code: "BODY_TOO_LARGE"},
		});
	});

	it("rejects invalid JSON", async () => {
		const response = await post(stub, "{");
		expect(response.status).toBe(400);
		expect(await response.json()).toEqual({
			v: 1,
			error: {code: "VALIDATION", message: "invalid JSON"},
		});
	});

	it.each(["null", "[]", '"card"', "42", "true"])(
		"rejects a non-object OG body %s",
		async (body) => {
			const response = await post(product, body, {
				"X-Request-Id": "og-validation",
			});
			expect(response.status).toBe(400);
			expect(response.headers.get("x-request-id")).toBe("og-validation");
			expect(await response.json()).toMatchObject({
				error: {code: "VALIDATION"},
			});
		},
	);

	it.each([
		{requestId: "bad\r\nheader"},
		{requestId: 42},
		{requestId: "r".repeat(129)},
		{assetVersion: "version with spaces"},
	])("rejects invalid OG body tokens %j", async (fields) => {
		const response = await post(product, JSON.stringify(fields));
		expect(response.status).toBe(400);
		expect(response.headers.get("x-request-id")).toBeNull();
		expect(await response.json()).toMatchObject({
			error: {code: "VALIDATION"},
		});
	});

	it.each(["X-Request-Id", "X-Mapsight-Asset-Version"])(
		"rejects an invalid %s OG header",
		async (header) => {
			const response = await post(product, "{}", {
				[header]: "invalid token",
			});
			expect(response.status).toBe(400);
			expect(response.headers.get("x-request-id")).toBeNull();
			expect(await response.json()).toMatchObject({
				error: {code: "VALIDATION"},
			});
		},
	);

	it.each([
		[{}, {requestId: "header-request", assetVersion: "header-version"}],
		[
			{requestId: "body-request", assetVersion: "body-version"},
			{requestId: "body-request", assetVersion: "body-version"},
		],
	])(
		"forwards validated OG tokens with body precedence %j",
		async (fields, expected) => {
			const response = await post(
				product,
				JSON.stringify({options: {requestUrl: "/tokens"}, ...fields}),
				{
					"X-Request-Id": "header-request",
					"X-Mapsight-Asset-Version": "header-version",
				},
			);
			expect(response.status).toBe(200);
			expect(response.headers.get("x-request-id")).toBe(
				expected.requestId,
			);
			expect(JSON.parse(await response.text())).toEqual(expected);
		},
	);

	it("streams the product module's PNG", async () => {
		const response = await post(
			product,
			JSON.stringify({
				preset: "test",
				options: {
					containerId: "mapsight-embed-1",
					requestUrl: "/plan/?feature=poi-1",
				},
			}),
		);
		expect(response.status).toBe(200);
		expect(response.headers.get("content-type")).toBe("image/png");
		expect(response.headers.get("content-length")).toBe(String(png.length));
		expect(Buffer.from(await response.arrayBuffer())).toEqual(png);
	});

	it("answers NOT_FOUND when the product module returns null", async () => {
		const response = await post(
			product,
			JSON.stringify({
				preset: "test",
				options: {
					containerId: "mapsight-embed-1",
					requestUrl: "/plan/",
				},
			}),
		);
		expect(response.status).toBe(404);
	});
});

describe("ssr sidecar state preservation in loadEnvelope", () => {
	let dir: string;
	let objectRender: SsrSidecarListen;
	let htmlOnlyObjectRender: SsrSidecarListen;
	let stringRender: SsrSidecarListen;
	let envelopeWithState: SsrSidecarListen;
	let envelopeWithoutState: SsrSidecarListen;

	beforeAll(async () => {
		dir = await mkdtemp(path.join(tmpdir(), "mapsight-ssr-state-"));

		const objectRenderPath = path.join(dir, "object-render.mjs");
		await writeFile(
			objectRenderPath,
			[
				"export function render(body) {",
				"\treturn {",
				'\t\thtml: `<div id="${body.options.containerId}"></div>`,',
				"\t\tstate: {fromRender: true, preset: body.preset},",
				"\t};",
				"}",
				"",
			].join("\n"),
		);
		objectRender = await startSsrSidecar({
			host: "127.0.0.1",
			port: 0,
			modulePath: objectRenderPath,
		});

		const htmlOnlyPath = path.join(dir, "html-only-object.mjs");
		await writeFile(
			htmlOnlyPath,
			[
				"export function render(body) {",
				"\treturn {",
				`\t\thtml: '<div id="' + body.options.containerId + '" data-dehydrated-state="{&quot;fromAttr&quot;:42}"></div>',`,
				"\t};",
				"}",
				"",
			].join("\n"),
		);
		htmlOnlyObjectRender = await startSsrSidecar({
			host: "127.0.0.1",
			port: 0,
			modulePath: htmlOnlyPath,
		});

		const stringRenderPath = path.join(dir, "string-render.mjs");
		await writeFile(
			stringRenderPath,
			[
				"export function render() {",
				`\treturn '<div id="s" data-dehydrated-state="{&quot;kind&quot;:&quot;string&quot;}"></div>';`,
				"}",
				"",
			].join("\n"),
		);
		stringRender = await startSsrSidecar({
			host: "127.0.0.1",
			port: 0,
			modulePath: stringRenderPath,
		});

		const envelopeWithStatePath = path.join(dir, "envelope-with-state.mjs");
		await writeFile(
			envelopeWithStatePath,
			[
				'export function render() { return "<div>fallback</div>"; }',
				"export function renderEnvelope(body) {",
				"\treturn {",
				'\t\thtml: `<div id="${body.options.containerId}"></div>`,',
				"\t\tstate: {envelopeState: true, preset: body.preset},",
				"\t\tpageMeta: {",
				'\t\t\ttitle: "Place A",',
				'\t\t\tdescription: "Desc",',
				'\t\t\tcanonicalUrl: "https://example.test/a",',
				'\t\t\tog: {title: "Place A", description: "Desc", url: "https://example.test/a", type: "place", image: "https://example.test/a.png"},',
				'\t\t\tjsonLd: {"@type": "Place"},',
				"\t\t},",
				"\t};",
				"}",
				"",
			].join("\n"),
		);
		envelopeWithState = await startSsrSidecar({
			host: "127.0.0.1",
			port: 0,
			modulePath: envelopeWithStatePath,
		});

		const envelopeWithoutStatePath = path.join(
			dir,
			"envelope-without-state.mjs",
		);
		await writeFile(
			envelopeWithoutStatePath,
			[
				'export function render() { return "<div>fallback</div>"; }',
				"export function renderEnvelope() {",
				"\treturn {",
				`\t\thtml: '<div id="e" data-dehydrated-state="{&quot;extracted&quot;:true}"></div>',`,
				"\t\tpageMeta: null,",
				"\t};",
				"}",
				"",
			].join("\n"),
		);
		envelopeWithoutState = await startSsrSidecar({
			host: "127.0.0.1",
			port: 0,
			modulePath: envelopeWithoutStatePath,
		});
	});

	afterAll(async () => {
		await Promise.all([
			objectRender.close(),
			htmlOnlyObjectRender.close(),
			stringRender.close(),
			envelopeWithState.close(),
			envelopeWithoutState.close(),
		]);
		await rm(dir, {recursive: true, force: true});
	});

	async function postV1(listen: SsrSidecarListen, body: unknown) {
		const response = await fetch(
			`http://127.0.0.1:${listen.port}/v1/render`,
			{
				method: "POST",
				headers: {"Content-Type": "application/json"},
				body: JSON.stringify(body),
			},
		);
		expect(response.status).toBe(200);
		return (await response.json()) as {
			v: number;
			html: string;
			state: unknown;
			pageMeta: unknown;
		};
	}

	it("preserves state when render() returns { html, state } with pageMeta: null", async () => {
		const payload = await postV1(objectRender, {
			preset: "simpleMap",
			options: {containerId: "embed-obj"},
		});
		expect(payload.html).toBe('<div id="embed-obj"></div>');
		expect(payload.state).toEqual({fromRender: true, preset: "simpleMap"});
		expect(payload.pageMeta).toBeNull();
	});

	it("falls back to fragment state when render() returns { html } without state", async () => {
		const payload = await postV1(htmlOnlyObjectRender, {
			preset: "simpleMap",
			options: {containerId: "embed-html-only"},
		});
		expect(payload.state).toEqual({fromAttr: 42});
		expect(payload.pageMeta).toBeNull();
	});

	it("stays backwards compatible when render() returns a plain string", async () => {
		const payload = await postV1(stringRender, {preset: "simpleMap"});
		expect(payload.state).toEqual({kind: "string"});
		expect(payload.pageMeta).toBeNull();
	});

	it("preserves state and pageMeta when renderEnvelope() returns { html, pageMeta, state }", async () => {
		const payload = await postV1(envelopeWithState, {
			preset: "infosite",
			options: {containerId: "embed-env"},
		});
		expect(payload.html).toBe('<div id="embed-env"></div>');
		expect(payload.state).toEqual({
			envelopeState: true,
			preset: "infosite",
		});
		expect(payload.pageMeta).toMatchObject({title: "Place A"});
	});

	it("extracts fragment state when renderEnvelope() omits state", async () => {
		const payload = await postV1(envelopeWithoutState, {
			preset: "infosite",
		});
		expect(payload.state).toEqual({extracted: true});
		expect(payload.pageMeta).toBeNull();
	});
});

describe("ssr sidecar error requestId echoing", () => {
	let dir: string;
	let failing: SsrSidecarListen;

	beforeAll(async () => {
		dir = await mkdtemp(path.join(tmpdir(), "mapsight-ssr-err-"));
		const modulePath = path.join(dir, "failing.mjs");
		await writeFile(
			modulePath,
			[
				"export function render(body) {",
				"\tif (body.preset === 'validation') {",
				"\t\tthrow Object.assign(new Error('missing field'), {statusCode: 400, ssrCode: 'VALIDATION'});",
				"\t}",
				"\tif (body.preset === 'timeout') {",
				"\t\tthrow Object.assign(new Error('too slow'), {ssrCode: 'RENDER_TIMEOUT'});",
				"\t}",
				"\tif (body.preset === 'bigint-state') {",
				"\t\treturn {html: '<div></div>', state: {id: 123n}};",
				"\t}",
				"\tthrow new Error('boom');",
				"}",
				"export function renderOgImage(body) {",
				"\tif (body.preset === 'timeout') {",
				"\t\tthrow Object.assign(new Error('og timeout'), {ssrCode: 'RENDER_TIMEOUT'});",
				"\t}",
				"\tthrow new Error('og boom');",
				"}",
				"",
			].join("\n"),
		);
		failing = await startSsrSidecar({
			host: "127.0.0.1",
			port: 0,
			modulePath,
		});
	});

	afterAll(async () => {
		await failing.close();
		await rm(dir, {recursive: true, force: true});
	});

	it.each([
		[
			"400 VALIDATION from render()",
			{preset: "validation"},
			400,
			"VALIDATION",
		],
		[
			"400 VALIDATION from invalid assetVersion",
			{preset: "ok", assetVersion: "bad value"},
			400,
			"VALIDATION",
		],
		["500 RENDER_FAILED", {preset: "boom"}, 500, "RENDER_FAILED"],
		["504 RENDER_TIMEOUT", {preset: "timeout"}, 504, "RENDER_TIMEOUT"],
	])(
		"echoes body requestId on /v1/render %s",
		async (_label, fields, expectedStatus, expectedCode) => {
			const response = await fetch(
				`http://127.0.0.1:${failing.port}/v1/render`,
				{
					method: "POST",
					headers: {
						"Content-Type": "application/json",
						"X-Request-Id": "header-id",
					},
					body: JSON.stringify({requestId: "body-err-id", ...fields}),
				},
			);
			expect(response.status).toBe(expectedStatus);
			expect(response.headers.get("x-request-id")).toBe("body-err-id");
			expect(await response.json()).toMatchObject({
				v: 1,
				error: {code: expectedCode},
			});
		},
	);

	it("echoes body requestId on /v1/render error even when X-Request-Id header is absent", async () => {
		const response = await fetch(
			`http://127.0.0.1:${failing.port}/v1/render`,
			{
				method: "POST",
				headers: {"Content-Type": "application/json"},
				body: JSON.stringify({
					preset: "boom",
					requestId: "body-only-id",
				}),
			},
		);
		expect(response.status).toBe(500);
		expect(response.headers.get("x-request-id")).toBe("body-only-id");
	});

	it("logs why a render failed, but does not tell the client", async () => {
		const log = vi.spyOn(console, "error").mockImplementation(() => {});
		try {
			const response = await fetch(
				`http://127.0.0.1:${failing.port}/v1/render`,
				{
					method: "POST",
					headers: {"Content-Type": "application/json"},
					body: JSON.stringify({preset: "boom", requestId: "id-1"}),
				},
			);

			expect(await response.text()).not.toContain("boom");
			expect(log).toHaveBeenCalledWith(
				"ssr v1:",
				"RENDER_FAILED",
				"render failed",
				"requestId=id-1",
				expect.objectContaining({message: "boom"}),
			);
		} finally {
			log.mockRestore();
		}
	});

	it("returns 500 with echoed requestId when render state is non-serializable", async () => {
		const response = await fetch(
			`http://127.0.0.1:${failing.port}/v1/render`,
			{
				method: "POST",
				headers: {"Content-Type": "application/json"},
				body: JSON.stringify({
					preset: "bigint-state",
					requestId: "bigint-err-id",
				}),
			},
		);
		expect(response.status).toBe(500);
		expect(response.headers.get("x-request-id")).toBe("bigint-err-id");
		expect(await response.json()).toEqual({
			v: 1,
			error: {code: "RENDER_FAILED", message: "render failed"},
		});

		// Server stays healthy after serialization error (no ERR_HTTP_HEADERS_SENT).
		const health = await fetch(`http://127.0.0.1:${failing.port}/health`);
		expect(health.status).toBe(200);
		expect(await health.text()).toBe("ok");
	});

	it("echoes header X-Request-Id on 413 BODY_TOO_LARGE", async () => {
		const response = await fetch(
			`http://127.0.0.1:${failing.port}/v1/render`,
			{
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					"X-Request-Id": "oversized-id",
				},
				body: JSON.stringify({padding: "x".repeat(300 * 1024)}),
			},
		);
		expect(response.status).toBe(413);
		expect(response.headers.get("x-request-id")).toBe("oversized-id");
	});

	it.each([
		["500 RENDER_FAILED", {preset: "boom"}, 500, "RENDER_FAILED"],
		["504 RENDER_TIMEOUT", {preset: "timeout"}, 504, "RENDER_TIMEOUT"],
	])(
		"echoes body requestId on /v1/og %s",
		async (_label, fields, expectedStatus, expectedCode) => {
			const response = await fetch(
				`http://127.0.0.1:${failing.port}/v1/og`,
				{
					method: "POST",
					headers: {"Content-Type": "application/json"},
					body: JSON.stringify({requestId: "og-body-id", ...fields}),
				},
			);
			expect(response.status).toBe(expectedStatus);
			expect(response.headers.get("x-request-id")).toBe("og-body-id");
			expect(await response.json()).toMatchObject({
				v: 1,
				error: {code: expectedCode},
			});
		},
	);
});

describe("ssr sidecar render timeout", () => {
	let dir: string;
	let listen: SsrSidecarListen;

	beforeAll(async () => {
		dir = await mkdtemp(path.join(tmpdir(), "mapsight-ssr-timeout-"));
		const modulePath = path.join(dir, "slow.mjs");
		await writeFile(
			modulePath,
			[
				"const aborted = [];",
				"function run({preset}, {signal}) {",
				"\tsignal.addEventListener('abort', () => aborted.push(preset));",
				"\tif (preset === 'aborted') return Buffer.from(JSON.stringify(aborted));",
				"\tif (preset === 'fast') return Promise.resolve(Buffer.from('fast'));",
				"\tif (preset === 'listens') return new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('stopped'))));",
				"\tif (preset === 'fails-late') return new Promise((_, reject) => setTimeout(() => reject(new Error('late')), 200));",
				"\treturn new Promise(() => {});",
				"}",
				"export async function render(body, context) {",
				"\treturn `<div>${await run(body, context)}</div>`;",
				"}",
				"export const renderOgImage = run;",
				"",
			].join("\n"),
		);
		listen = await startSsrSidecar({
			host: "127.0.0.1",
			port: 0,
			modulePath,
			renderTimeoutMs: 100,
		});
	});

	afterAll(async () => {
		await listen.close();
		await rm(dir, {recursive: true, force: true});
	});

	function post(route: string, preset: string, {port} = listen) {
		return fetch(`http://127.0.0.1:${port}${route}`, {
			method: "POST",
			headers: {"Content-Type": "application/json"},
			body: JSON.stringify({preset, requestId: preset}),
		});
	}

	async function abortedPresets() {
		const response = await post("/v1/og", "aborted");
		return (await response.json()) as string[];
	}

	it.each([
		["/v1/render", "never"],
		["/v1/render", "listens"],
		["/v1/render", "fails-late"],
		["/v1/og", "never-og"],
	])("%s answers 504 and aborts (%s)", async (route, preset) => {
		const log = vi.spyOn(console, "error").mockImplementation(() => {});
		try {
			const response = await post(route, preset);
			expect(response.status).toBe(504);
			expect(response.headers.get("x-request-id")).toBe(preset);
			expect(await response.json()).toEqual({
				v: 1,
				error: {code: "RENDER_TIMEOUT", message: "render timed out"},
			});
			expect(await abortedPresets()).toContain(preset);
		} finally {
			log.mockRestore();
		}
	});

	it("answers 504 and aborts if renderEnvelope() is too slow", async () => {
		const log = vi.spyOn(console, "error").mockImplementation(() => {});
		const modulePath = path.join(dir, "slow-envelope.mjs");
		await writeFile(
			modulePath,
			[
				"let isAborted = false;",
				"export const render = () => '<div></div>';",
				"export function renderEnvelope(_body, {signal}) {",
				"\tsignal.addEventListener('abort', () => { isAborted = true; });",
				"\treturn new Promise(() => {});",
				"}",
				"export const renderOgImage = () => Buffer.from(String(isAborted));",
				"",
			].join("\n"),
		);
		const envelope = await startSsrSidecar({
			host: "127.0.0.1",
			port: 0,
			modulePath,
			renderTimeoutMs: 100,
		});
		try {
			const [rendered, isAborted] = [
				await post("/v1/render", "never", envelope),
				await post("/v1/og", "aborted", envelope),
			];
			expect(rendered.status).toBe(504);
			expect(await rendered.json()).toMatchObject({
				error: {code: "RENDER_TIMEOUT"},
			});
			expect(await isAborted.text()).toBe("true");
		} finally {
			await envelope.close();
			log.mockRestore();
		}
	});

	it("does not abort after a render that was fast enough", async () => {
		const response = await post("/v1/render", "fast");
		expect(await response.json()).toMatchObject({html: "<div>fast</div>"});
		await new Promise((resolve) => {
			setTimeout(resolve, 200);
		});
		expect(await abortedPresets()).not.toContain("fast");
	});

	it("reads MAPSIGHT_SSR_RENDER_TIMEOUT_MS", async () => {
		expect(parseRenderTimeoutMs(undefined)).toBe(75_000);
		expect(parseRenderTimeoutMs("")).toBe(75_000);
		expect(parseRenderTimeoutMs(" 8000 ")).toBe(8000);
		expect(parseRenderTimeoutMs("0")).toBe(0);
		for (const invalid of ["8s", "-1", "1.5", "1e3", "2147483648", NaN]) {
			expect(() => parseRenderTimeoutMs(invalid)).toThrow(
				/Invalid MAPSIGHT_SSR_RENDER_TIMEOUT_MS/,
			);
		}

		vi.stubEnv("MAPSIGHT_SSR_RENDER_TIMEOUT_MS", "8s");
		try {
			await expect(
				startSsrSidecar({host: "127.0.0.1", port: 0}),
			).rejects.toThrow(/Invalid MAPSIGHT_SSR_RENDER_TIMEOUT_MS/);
		} finally {
			vi.unstubAllEnvs();
		}
	});
});

describe("parseSsrPort and port validation", () => {
	it("defaults to 4123 when unset and accepts valid integer ports 0..65535", () => {
		expect(parseSsrPort(undefined)).toBe(4123);
		expect(parseSsrPort(0)).toBe(0);
		expect(parseSsrPort(80)).toBe(80);
		expect(parseSsrPort(65535)).toBe(65535);
		expect(parseSsrPort("0")).toBe(0);
		expect(parseSsrPort("4123")).toBe(4123);
		expect(parseSsrPort(" 8080 ")).toBe(8080);
		expect(parseSsrPort("65535")).toBe(65535);
	});

	it.each<string | number>([
		"",
		"   ",
		"abc",
		"3000abc",
		"-1",
		"70000",
		"65536",
		"3000.5",
		"1e3",
		"0x10",
		"+4123",
		"NaN",
		"Infinity",
		Number.NaN,
		-1,
		70000,
		3000.5,
		Number.POSITIVE_INFINITY,
	])("rejects invalid port %j", (invalid) => {
		expect(() => parseSsrPort(invalid)).toThrow(
			/Invalid MAPSIGHT_SSR_PORT/,
		);
	});

	it("rejects invalid MAPSIGHT_SSR_PORT env var in startSsrSidecar", async () => {
		const previous = process.env.MAPSIGHT_SSR_PORT;
		process.env.MAPSIGHT_SSR_PORT = "3000abc";
		try {
			await expect(
				startSsrSidecar({
					host: "127.0.0.1",
					modulePath: fileURLToPath(
						new URL("./render.ts", import.meta.url),
					),
				}),
			).rejects.toThrow(/Invalid MAPSIGHT_SSR_PORT/);
		} finally {
			if (previous === undefined) {
				delete process.env.MAPSIGHT_SSR_PORT;
			} else {
				process.env.MAPSIGHT_SSR_PORT = previous;
			}
		}
	});
});

describe("CLI detection, shebang, and graceful shutdown", () => {
	const serverSourcePath = fileURLToPath(
		new URL("./server.ts", import.meta.url),
	);
	const renderSourcePath = fileURLToPath(
		new URL("./render.ts", import.meta.url),
	);

	it("starts src/server.ts with a node shebang", async () => {
		const source = await readFile(serverSourcePath, "utf8");
		expect(source.startsWith("#!/usr/bin/env node\n")).toBe(true);
	});

	it("resolves symlinks in isExecutedAsCli() and falls back safely", async () => {
		const dir = await mkdtemp(path.join(tmpdir(), "mapsight-ssr-cli-"));
		try {
			const linkPath = path.join(dir, "mapsight-ssr-sidecar");
			await symlink(serverSourcePath, linkPath);
			const moduleUrl = pathToFileURL(serverSourcePath).href;

			expect(isExecutedAsCli(undefined, moduleUrl)).toBe(false);
			expect(isExecutedAsCli("", moduleUrl)).toBe(false);
			expect(isExecutedAsCli(serverSourcePath, moduleUrl)).toBe(true);
			expect(isExecutedAsCli(linkPath, moduleUrl)).toBe(true);
			expect(
				isExecutedAsCli(path.join(dir, "does-not-exist.js"), moduleUrl),
			).toBe(false);
		} finally {
			await rm(dir, {recursive: true, force: true});
		}
	});

	it("does not leak SIGTERM/SIGINT listeners across repeated starts", async () => {
		const beforeTerm = process.listenerCount("SIGTERM");
		const beforeInt = process.listenerCount("SIGINT");

		const plain = await startSsrSidecar({
			host: "127.0.0.1",
			port: 0,
			modulePath: renderSourcePath,
		});
		expect(process.listenerCount("SIGTERM")).toBe(beforeTerm);
		expect(process.listenerCount("SIGINT")).toBe(beforeInt);
		await plain.close();

		const managed = await startSsrSidecar({
			host: "127.0.0.1",
			port: 0,
			modulePath: renderSourcePath,
			handleSignals: true,
		});
		expect(process.listenerCount("SIGTERM")).toBe(beforeTerm + 1);
		expect(process.listenerCount("SIGINT")).toBe(beforeInt + 1);

		// Calling close() repeatedly is idempotent and cleans up signal listeners.
		await Promise.all([managed.close(), managed.close()]);
		expect(process.listenerCount("SIGTERM")).toBe(beforeTerm);
		expect(process.listenerCount("SIGINT")).toBe(beforeInt);
	});

	it("drains active requests and enforces safety timeout on stalled sockets", async () => {
		const dir = await mkdtemp(path.join(tmpdir(), "mapsight-ssr-drain-"));
		const slowModulePath = path.join(dir, "slow.mjs");
		await writeFile(
			slowModulePath,
			[
				"let markStarted;",
				"let release;",
				"export const requestStarted = new Promise((resolve) => { markStarted = resolve; });",
				"const gate = new Promise((resolve) => { release = resolve; });",
				"export function releaseRequest() { release(); }",
				"export async function render(body) {",
				"\tmarkStarted();",
				"\tawait gate;",
				'\treturn `<div id="${body.options.containerId}" data-dehydrated-state="{}"></div>`;',
				"}",
				"",
			].join("\n"),
		);

		try {
			const listen = await startSsrSidecar({
				host: "127.0.0.1",
				port: 0,
				modulePath: slowModulePath,
			});
			const slowModule = (await import(
				pathToFileURL(slowModulePath).href
			)) as {
				requestStarted: Promise<void>;
				releaseRequest: () => void;
			};

			// Start an in-flight request, synchronize on handler entry, then trigger close().
			const inFlight = fetch(
				`http://127.0.0.1:${listen.port}/v1/render`,
				{
					method: "POST",
					headers: {"Content-Type": "application/json"},
					body: JSON.stringify({options: {containerId: "drain-1"}}),
				},
			);
			await slowModule.requestStarted;

			let closeSettled = false;
			const closing = listen.close(5000).then(() => {
				closeSettled = true;
			});
			await new Promise((resolve) => setTimeout(resolve, 20));
			expect(closeSettled).toBe(false);

			slowModule.releaseRequest();
			const response = await inFlight;
			expect(response.status).toBe(200);
			await closing;
			expect(closeSettled).toBe(true);

			// Verify stalled raw TCP connection is forcibly closed when safety timeout fires.
			const stalledListen = await startSsrSidecar({
				host: "127.0.0.1",
				port: 0,
				modulePath: renderSourcePath,
			});
			const requestReceived = new Promise<void>((resolve) => {
				stalledListen.server.once("request", () => resolve());
			});
			const socket = net.createConnection({
				host: "127.0.0.1",
				port: stalledListen.port,
			});
			let socketClosed = false;
			const socketClosedPromise = new Promise<void>((resolve) => {
				socket.once("close", () => {
					socketClosed = true;
					resolve();
				});
			});
			socket.on("error", () => {
				// Expected when closeAllConnections() resets the stalled socket.
			});
			await new Promise<void>((resolve) => {
				socket.once("connect", () => {
					socket.write(
						"POST /v1/render HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Length: 100\r\n\r\n",
					);
					resolve();
				});
			});
			await requestReceived;

			const closeStarted = performance.now();
			await stalledListen.close(80);
			await socketClosedPromise;
			expect(socketClosed).toBe(true);
			expect(performance.now() - closeStarted).toBeGreaterThanOrEqual(60);
			socket.destroy();
		} finally {
			await rm(dir, {recursive: true, force: true});
		}
	});

	it("keeps signal listeners attached while draining, ignores duplicate signals, and enforces hard exit deadline", async () => {
		const beforeTerm = process.listenerCount("SIGTERM");
		const beforeInt = process.listenerCount("SIGINT");

		// Case 1: duplicate signal while draining is ignored and listeners clean up in finally.
		let resolveClose!: () => void;
		const closeDeferred = new Promise<void>((resolve) => {
			resolveClose = resolve;
		});
		const closeSpy = vi.fn(() => closeDeferred);
		const onExitSpy = vi.fn();
		const fakeServer = new EventEmitter() as unknown as http.Server;

		installShutdownHandlers(
			{server: fakeServer, close: closeSpy},
			{timeoutMs: 5000, onExit: onExitSpy},
		);
		expect(process.listenerCount("SIGTERM")).toBe(beforeTerm + 1);
		expect(process.listenerCount("SIGINT")).toBe(beforeInt + 1);

		process.emit("SIGTERM", "SIGTERM");
		expect(closeSpy).toHaveBeenCalledTimes(1);
		// Listeners stay attached while draining so a second signal is absorbed cleanly.
		expect(process.listenerCount("SIGTERM")).toBe(beforeTerm + 1);
		process.emit("SIGTERM", "SIGTERM");
		process.emit("SIGINT", "SIGINT");
		expect(closeSpy).toHaveBeenCalledTimes(1);
		expect(onExitSpy).not.toHaveBeenCalled();

		resolveClose();
		await new Promise((resolve) => setTimeout(resolve, 10));
		expect(onExitSpy).toHaveBeenCalledWith(0);
		expect(process.listenerCount("SIGTERM")).toBe(beforeTerm);
		expect(process.listenerCount("SIGINT")).toBe(beforeInt);

		// Case 2: hanging close() hits hard deadline and invokes onExit(1).
		const neverClose = vi.fn(() => new Promise<void>(() => {}));
		const onDeadlineExit = vi.fn();
		const fakeServer2 = new EventEmitter() as unknown as http.Server;

		installShutdownHandlers(
			{server: fakeServer2, close: neverClose},
			{timeoutMs: 30, onExit: onDeadlineExit},
		);
		process.emit("SIGTERM", "SIGTERM");
		await new Promise((resolve) => setTimeout(resolve, 150));
		expect(onDeadlineExit).toHaveBeenCalledWith(1);
		expect(process.listenerCount("SIGTERM")).toBe(beforeTerm);
		expect(process.listenerCount("SIGINT")).toBe(beforeInt);
	});

	it("forces clean CLI exit on SIGTERM even when product module holds a referenced interval", async () => {
		const dir = await mkdtemp(
			path.join(tmpdir(), "mapsight-ssr-interval-"),
		);
		const linkPath = path.join(dir, "mapsight-ssr-sidecar.ts");
		const intervalModulePath = path.join(dir, "interval-render.mjs");
		await symlink(serverSourcePath, linkPath);
		await writeFile(
			intervalModulePath,
			[
				"// Referenced interval that would keep Node alive without CLI hard exit.",
				"setInterval(() => {}, 1000);",
				"export function render(body) {",
				'\treturn `<div id="${body.options.containerId}" data-dehydrated-state="{}"></div>`;',
				"}",
				"",
			].join("\n"),
		);

		const child = spawn(process.execPath, [linkPath], {
			env: {
				...process.env,
				MAPSIGHT_SSR_HOST: "127.0.0.1",
				MAPSIGHT_SSR_PORT: "0",
				MAPSIGHT_SSR_MODULE: intervalModulePath,
			},
			stdio: ["ignore", "pipe", "pipe"],
		});

		try {
			const port = await new Promise<number>((resolve, reject) => {
				let stdout = "";
				let stderr = "";
				const timer = setTimeout(() => {
					reject(
						new Error(
							`Timed out waiting for CLI startup. stdout=${stdout} stderr=${stderr}`,
						),
					);
				}, 10_000);
				child.stdout.on("data", (chunk: Buffer) => {
					stdout += chunk.toString("utf8");
					const match = stdout.match(
						/mapsight ssr listening on http:\/\/127\.0\.0\.1:(\d+)/,
					);
					if (match?.[1]) {
						clearTimeout(timer);
						resolve(Number(match[1]));
					}
				});
				child.stderr.on("data", (chunk: Buffer) => {
					stderr += chunk.toString("utf8");
				});
				child.once("exit", (code, exitSignal) => {
					clearTimeout(timer);
					reject(
						new Error(
							`CLI exited early (code=${String(code)}, signal=${String(exitSignal)}). stderr=${stderr}`,
						),
					);
				});
			});

			const health = await fetch(`http://127.0.0.1:${port}/health`);
			expect(health.status).toBe(200);

			const exitPromise = new Promise<{
				code: number | null;
				signal: NodeJS.Signals | null;
			}>((resolve, reject) => {
				const timer = setTimeout(() => {
					child.kill("SIGKILL");
					reject(
						new Error(
							"CLI stayed alive past shutdown despite SIGTERM",
						),
					);
				}, 5_000);
				child.once("exit", (code, exitSignal) => {
					clearTimeout(timer);
					resolve({code, signal: exitSignal});
				});
			});

			child.kill("SIGTERM");
			expect(await exitPromise).toEqual({code: 0, signal: null});
		} finally {
			if (child.exitCode === null && child.signalCode === null) {
				child.kill("SIGKILL");
			}
			await rm(dir, {recursive: true, force: true});
		}
	});

	it.each(["SIGTERM", "SIGINT"] as const)(
		"starts via symlinked CLI entrypoint and shuts down cleanly on %s",
		async (signal) => {
			const dir = await mkdtemp(
				path.join(tmpdir(), "mapsight-ssr-spawn-"),
			);
			const linkPath = path.join(dir, "mapsight-ssr-sidecar.ts");
			await symlink(serverSourcePath, linkPath);

			const child = spawn(process.execPath, [linkPath], {
				env: {
					...process.env,
					MAPSIGHT_SSR_HOST: "127.0.0.1",
					MAPSIGHT_SSR_PORT: "0",
					MAPSIGHT_SSR_MODULE: renderSourcePath,
				},
				stdio: ["ignore", "pipe", "pipe"],
			});

			try {
				const port = await new Promise<number>((resolve, reject) => {
					let stdout = "";
					let stderr = "";
					const timer = setTimeout(() => {
						reject(
							new Error(
								`Timed out waiting for CLI startup. stdout=${stdout} stderr=${stderr}`,
							),
						);
					}, 10_000);

					child.stdout.on("data", (chunk: Buffer) => {
						stdout += chunk.toString("utf8");
						const match = stdout.match(
							/mapsight ssr listening on http:\/\/127\.0\.0\.1:(\d+)/,
						);
						if (match?.[1]) {
							clearTimeout(timer);
							resolve(Number(match[1]));
						}
					});
					child.stderr.on("data", (chunk: Buffer) => {
						stderr += chunk.toString("utf8");
					});
					child.once("exit", (code, exitSignal) => {
						clearTimeout(timer);
						reject(
							new Error(
								`CLI exited early (code=${String(code)}, signal=${String(exitSignal)}). stderr=${stderr}`,
							),
						);
					});
				});

				const health = await fetch(`http://127.0.0.1:${port}/health`);
				expect(health.status).toBe(200);
				expect(await health.text()).toBe("ok");

				const exitPromise = new Promise<{
					code: number | null;
					signal: NodeJS.Signals | null;
				}>((resolve, reject) => {
					const timer = setTimeout(() => {
						child.kill("SIGKILL");
						reject(new Error(`CLI did not exit on ${signal}`));
					}, 10_000);
					child.once("exit", (code, exitSignal) => {
						clearTimeout(timer);
						resolve({code, signal: exitSignal});
					});
				});

				child.kill(signal);
				const exit = await exitPromise;
				expect(exit).toEqual({code: 0, signal: null});
			} finally {
				if (child.exitCode === null && child.signalCode === null) {
					child.kill("SIGKILL");
				}
				await rm(dir, {recursive: true, force: true});
			}
		},
	);
});

describe("ssr sidecar opt-in feature-source cache and POST /v1/purge", () => {
	let dir: string;
	let modulePath: string;
	let upstream: http.Server;
	let upstreamOrigin: string;
	let upstreamHits = 0;
	let upstreamVersion = 1;
	let upstreamCacheControl = "public, max-age=60";

	beforeAll(async () => {
		upstream = http.createServer((req, res) => {
			upstreamHits++;
			const etag = `W/"feed-${upstreamVersion}"`;
			if (req.url === "/places.geojson" || req.url === "/extra.geojson") {
				if (req.headers["if-none-match"] === etag) {
					res.writeHead(304, {
						ETag: etag,
						"Cache-Control": upstreamCacheControl,
					});
					res.end();
					return;
				}
				const id = req.url === "/places.geojson" ? "p1" : "e1";
				const feature = {
					type: "Feature",
					id,
					geometry: {type: "Point", coordinates: [10, 52]},
					properties: {title: `Place ${id} v${upstreamVersion}`},
				};
				res.writeHead(200, {
					"Content-Type": "application/geo+json; charset=utf-8",
					ETag: etag,
					"Cache-Control": upstreamCacheControl,
				});
				res.end(
					JSON.stringify({
						type: "FeatureCollection",
						features: [feature],
					}),
				);
				return;
			}
			res.writeHead(404);
			res.end("not found");
		});
		await new Promise<void>((resolve) =>
			upstream.listen(0, "127.0.0.1", () => resolve()),
		);
		const addr = upstream.address();
		if (!addr || typeof addr === "string") {
			throw new Error("failed to bind upstream test server");
		}
		upstreamOrigin = `http://127.0.0.1:${addr.port}`;

		dir = await mkdtemp(path.join(tmpdir(), "mapsight-ssr-cache-"));
		modulePath = path.join(dir, "cached-render.mjs");
		await writeFile(
			modulePath,
			[
				"export async function render(body, {signal}) {",
				"\tconst url = body.options?.featureSourceUrl;",
				"\tconst headers = body.options?.ifNoneMatch ? {'If-None-Match': body.options.ifNoneMatch} : undefined;",
				"\tconst response = await fetch(url, {headers, signal});",
				"\tif (response.status === 304) {",
				'\t\treturn {html: `<div id="${body.options.containerId}">304</div>`, state: {notModified: true}};',
				"\t}",
				"\tconst data = await response.json();",
				"\tconst featuresById = Object.fromEntries(data.features.map((f) => [f.id, f]));",
				"\tconst state = {",
				"\t\tfeatureSources: {",
				"\t\t\tplaces: {",
				"\t\t\t\ttype: 'xhr-json',",
				"\t\t\t\turl,",
				"\t\t\t\tdata,",
				"\t\t\t\tids: data.features.map((f) => f.id),",
				"\t\t\t\tfeaturesById,",
				"\t\t\t},",
				"\t\t},",
				"\t\tapp: {title: data.features[0]?.properties?.title ?? ''},",
				"\t};",
				"\tconst encoded = JSON.stringify(state).replaceAll('&', '&amp;').replaceAll(\"'\", '&#39;').replaceAll('\"', '&quot;').replaceAll('<', '&lt;');",
				'\treturn `<div id="${body.options.containerId}" class="mapsight-embed" data-dehydrated-state=\'${encoded}\'><div>${state.app.title}</div></div>`;',
				"}",
				"export function purge(urls) {",
				"\treturn urls ? urls.map((u) => `module:${u}`) : ['module:all'];",
				"}",
				"",
			].join("\n"),
		);
	});

	afterAll(async () => {
		await new Promise<void>((resolve, reject) =>
			upstream.close((err) => (err ? reject(err) : resolve())),
		);
		await rm(dir, {recursive: true, force: true});
	});

	it("keeps feature-source cache and dehydrated-state trimming off by default", async () => {
		upstreamHits = 0;
		upstreamVersion = 1;
		const listen = await startSsrSidecar({
			host: "127.0.0.1",
			port: 0,
			modulePath,
		});
		try {
			expect(listen.featureSourceCache).toBeUndefined();
			const url = `${upstreamOrigin}/places.geojson`;
			for (let i = 0; i < 3; i++) {
				const res = await fetch(
					`http://127.0.0.1:${listen.port}/v1/render`,
					{
						method: "POST",
						headers: {"Content-Type": "application/json"},
						body: JSON.stringify({
							preset: "demo",
							options: {
								containerId: "embed-default",
								featureSourceUrl: url,
							},
						}),
					},
				);
				expect(res.status).toBe(200);
				const payload = (await res.json()) as {
					html: string;
					state: {
						featureSources: {
							places: {ids?: string[]; featuresById?: unknown};
						};
					};
				};
				expect(payload.state.featureSources.places.ids).toEqual(["p1"]);
				expect(
					payload.state.featureSources.places.featuresById,
				).toBeDefined();
				const fromHtml = extractStateFromFragment(payload.html) as {
					featureSources: {
						places: {ids?: string[]; featuresById?: unknown};
					};
				};
				expect(fromHtml.featureSources.places.ids).toEqual(["p1"]);
			}
			expect(upstreamHits).toBe(3);
		} finally {
			await listen.close();
		}
	});

	it("serves warm renders from bounded cache, bypasses caller If-None-Match, and purges via POST /v1/purge and POST /purge", async () => {
		upstreamHits = 0;
		upstreamVersion = 1;
		upstreamCacheControl = "public, max-age=60";
		const fetchBefore = globalThis.fetch;

		const listen = await startSsrSidecar({
			host: "127.0.0.1",
			port: 0,
			modulePath,
			featureSourceCache: {maxEntries: 8, ttlMs: 60_000},
		});
		try {
			expect(listen.featureSourceCache).toBeDefined();
			const placesUrl = `${upstreamOrigin}/places.geojson`;
			const extraUrl = `${upstreamOrigin}/extra.geojson`;

			const renderUrl = (
				featureSourceUrl: string,
				ifNoneMatch?: string,
			) =>
				fetch(`http://127.0.0.1:${listen.port}/v1/render`, {
					method: "POST",
					headers: {"Content-Type": "application/json"},
					body: JSON.stringify({
						preset: "demo",
						options: {
							containerId: "embed-cached",
							featureSourceUrl,
							...(ifNoneMatch ? {ifNoneMatch} : {}),
						},
					}),
				});

			// 6 concurrent cold renders coalesce into 1 upstream fetch
			const burst = await Promise.all(
				Array.from({length: 6}, () => renderUrl(placesUrl)),
			);
			for (const res of burst) {
				expect(res.status).toBe(200);
				const payload = (await res.json()) as {
					state: {app: {title: string}};
				};
				expect(payload.state.app.title).toBe("Place p1 v1");
			}
			expect(upstreamHits).toBe(1);

			// Warm follow-up renders hit 0 upstream requests
			for (let i = 0; i < 4; i++) {
				const res = await renderUrl(placesUrl);
				expect(res.status).toBe(200);
			}
			expect(upstreamHits).toBe(1);

			// Caller conditional header bypasses sidecar cache and sees 304
			const bypassRes = await renderUrl(placesUrl, 'W/"feed-1"');
			expect(bypassRes.status).toBe(200);
			expect(await bypassRes.json()).toMatchObject({
				state: {notModified: true},
			});
			expect(upstreamHits).toBe(2);

			// Cache a second source too
			expect((await renderUrl(extraUrl)).status).toBe(200);
			expect(upstreamHits).toBe(3);

			// Bump upstream version and purge ONLY placesUrl via POST /v1/purge
			upstreamVersion = 2;
			const targetedPurge = await fetch(
				`http://127.0.0.1:${listen.port}/v1/purge`,
				{
					method: "POST",
					headers: {
						"Content-Type": "application/json",
						"X-Request-Id": "purge-1",
					},
					body: JSON.stringify({urls: [placesUrl]}),
				},
			);
			expect(targetedPurge.status).toBe(200);
			expect(targetedPurge.headers.get("x-request-id")).toBe("purge-1");
			expect(await targetedPurge.json()).toEqual([
				placesUrl,
				`module:${placesUrl}`,
			]);

			// placesUrl fetches fresh v2; extraUrl stays cached at v1
			const refreshedPlaces = (await (
				await renderUrl(placesUrl)
			).json()) as {state: {app: {title: string}}};
			const stillCachedExtra = (await (
				await renderUrl(extraUrl)
			).json()) as {state: {app: {title: string}}};
			expect(refreshedPlaces.state.app.title).toBe("Place p1 v2");
			expect(stillCachedExtra.state.app.title).toBe("Place e1 v1");
			expect(upstreamHits).toBe(4);

			// Clear-all via POST /purge clears everything
			const clearAll = await fetch(
				`http://127.0.0.1:${listen.port}/purge`,
				{
					method: "POST",
					headers: {
						"Content-Type": "application/json",
						"X-Request-Id": "purge-all",
					},
					body: "{}",
				},
			);
			expect(clearAll.status).toBe(200);
			expect(clearAll.headers.get("x-request-id")).toBe("purge-all");
			expect(await clearAll.json()).toEqual([
				placesUrl,
				extraUrl,
				"module:all",
			]);

			// Validation and X-Request-Id errors on POST /v1/purge
			const badJson = await fetch(
				`http://127.0.0.1:${listen.port}/v1/purge`,
				{
					method: "POST",
					headers: {
						"Content-Type": "application/json",
						"X-Request-Id": "purge-bad",
					},
					body: "{",
				},
			);
			expect(badJson.status).toBe(400);
			expect(badJson.headers.get("x-request-id")).toBe("purge-bad");
			expect(await badJson.json()).toMatchObject({
				v: 1,
				error: {code: "VALIDATION"},
			});

			const badReqId = await fetch(
				`http://127.0.0.1:${listen.port}/v1/purge`,
				{
					method: "POST",
					headers: {
						"Content-Type": "application/json",
						"X-Request-Id": "bad id",
					},
					body: "{}",
				},
			);
			expect(badReqId.status).toBe(400);
			expect(badReqId.headers.get("x-request-id")).toBeNull();
		} finally {
			await listen.close();
		}

		// Closing the sidecar cleanly restores globalThis.fetch
		expect(globalThis.fetch).toBe(fetchBefore);
	});

	it("trims redundant dehydrated state in both html and state when opted in via env", async () => {
		upstreamHits = 0;
		upstreamVersion = 1;
		vi.stubEnv("MAPSIGHT_SSR_TRIM_DEHYDRATED_STATE", "true");
		vi.stubEnv("MAPSIGHT_SSR_FEATURE_CACHE_MAX_ENTRIES", "16");
		vi.stubEnv("MAPSIGHT_SSR_FEATURE_CACHE_TTL_MS", "30000");

		let listen: SsrSidecarListen | undefined;
		try {
			listen = await startSsrSidecar({
				host: "127.0.0.1",
				port: 0,
				modulePath,
			});
			expect(listen.featureSourceCache?.stats().maxEntries).toBe(16);

			const res = await fetch(
				`http://127.0.0.1:${listen.port}/v1/render`,
				{
					method: "POST",
					headers: {"Content-Type": "application/json"},
					body: JSON.stringify({
						preset: "demo",
						options: {
							containerId: "embed-trimmed",
							featureSourceUrl: `${upstreamOrigin}/places.geojson`,
						},
					}),
				},
			);
			expect(res.status).toBe(200);
			const payload = (await res.json()) as {
				html: string;
				state: {
					featureSources: {
						places: Record<string, unknown>;
					};
					app: {title: string};
				};
			};

			expect(
				Object.hasOwn(payload.state.featureSources.places, "ids"),
			).toBe(false);
			expect(
				Object.hasOwn(
					payload.state.featureSources.places,
					"featuresById",
				),
			).toBe(false);
			expect(payload.state.featureSources.places.data).toBeDefined();
			expect(payload.state.app.title).toBe("Place p1 v1");
			expect(payload.html).toContain("<div>Place p1 v1</div>");

			const htmlState = extractStateFromFragment(payload.html) as {
				featureSources: {
					places: Record<string, unknown>;
				};
			};
			expect(Object.hasOwn(htmlState.featureSources.places, "ids")).toBe(
				false,
			);
			expect(
				Object.hasOwn(htmlState.featureSources.places, "featuresById"),
			).toBe(false);
			expect(htmlState).toEqual(payload.state);
		} finally {
			if (listen) {
				await listen.close();
			}
			vi.unstubAllEnvs();
		}
	});

	it("revalidates ETag 304 over HTTP and purges sidecar cache when module has no purge()", async () => {
		upstreamHits = 0;
		upstreamVersion = 1;
		upstreamCacheControl = "no-cache";
		const noPurgePath = path.join(dir, "no-purge-render.mjs");
		await writeFile(
			noPurgePath,
			[
				"export async function render(body, {signal}) {",
				"\tconst response = await fetch(body.options.featureSourceUrl, {signal});",
				"\tconst data = await response.json();",
				'\treturn `<div id="${body.options.containerId}" data-dehydrated-state="{}">${data.features[0].properties.title}</div>`;',
				"}",
				"",
			].join("\n"),
		);
		const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
		const listen = await startSsrSidecar({
			host: "127.0.0.1",
			port: 0,
			modulePath: noPurgePath,
			featureSourceCache: {maxEntries: 4, ttlMs: 60_000},
		});
		try {
			const placesUrl = `${upstreamOrigin}/places.geojson`;
			const postRender = () =>
				fetch(`http://127.0.0.1:${listen.port}/v1/render`, {
					method: "POST",
					headers: {"Content-Type": "application/json"},
					body: JSON.stringify({
						options: {
							containerId: "embed-etag",
							featureSourceUrl: placesUrl,
						},
					}),
				});

			const r1 = (await (await postRender()).json()) as {html: string};
			const r2 = (await (await postRender()).json()) as {html: string};
			expect(r1.html).toContain("Place p1 v1");
			expect(r2.html).toContain("Place p1 v1");
			expect(upstreamHits).toBe(2);
			expect(listen.featureSourceCache?.stats().revalidated).toBe(1);

			// Oversized POST /v1/purge returns 413 with Connection: close
			const bigPurge = await fetch(
				`http://127.0.0.1:${listen.port}/v1/purge`,
				{
					method: "POST",
					headers: {"Content-Type": "application/json"},
					body: JSON.stringify({urls: ["x".repeat(300 * 1024)]}),
				},
			);
			expect(bigPurge.status).toBe(413);
			expect(bigPurge.headers.get("connection")).toBe("close");
			expect(await bigPurge.json()).toMatchObject({
				v: 1,
				error: {code: "BODY_TOO_LARGE"},
			});

			// Purging sidecar cache works even when module has no purge() export
			warn.mockClear();
			const purgeRes = await fetch(
				`http://127.0.0.1:${listen.port}/v1/purge`,
				{
					method: "POST",
					headers: {"Content-Type": "application/json"},
					body: JSON.stringify({urls: [placesUrl]}),
				},
			);
			expect(purgeRes.status).toBe(200);
			expect(await purgeRes.json()).toEqual([placesUrl]);
			expect(warn).not.toHaveBeenCalled();
		} finally {
			warn.mockRestore();
			await listen.close();
		}
	});

	it("rejects invalid cache or trim environment variables at startup", async () => {
		for (const [envVar, badVal, pattern] of [
			[
				"MAPSIGHT_SSR_FEATURE_CACHE_MAX_ENTRIES",
				"many",
				/Invalid MAPSIGHT_SSR_FEATURE_CACHE_MAX_ENTRIES/,
			],
			[
				"MAPSIGHT_SSR_FEATURE_CACHE_TTL_MS",
				"0",
				/Invalid MAPSIGHT_SSR_FEATURE_CACHE_TTL_MS/,
			],
			[
				"MAPSIGHT_SSR_FEATURE_CACHE_MAX_ENTRY_BYTES",
				"-1",
				/Invalid MAPSIGHT_SSR_FEATURE_CACHE_MAX_ENTRY_BYTES/,
			],
			[
				"MAPSIGHT_SSR_TRIM_DEHYDRATED_STATE",
				"maybe",
				/Invalid MAPSIGHT_SSR_TRIM_DEHYDRATED_STATE/,
			],
		] as const) {
			vi.stubEnv(envVar, badVal);
			try {
				await expect(
					startSsrSidecar({host: "127.0.0.1", port: 0, modulePath}),
				).rejects.toThrow(pattern);
			} finally {
				vi.unstubAllEnvs();
			}
		}
	});
});
