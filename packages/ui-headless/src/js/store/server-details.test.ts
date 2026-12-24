import http from "node:http";
import type {AddressInfo} from "node:net";
import {gzipSync} from "node:zlib";

import {afterAll, afterEach, beforeAll, describe, expect, it, vi} from "vitest";

import {DETAILS_CONTENT_STATE_KEY} from "../config/constants/app";
import {createHeadlessMapsightStore} from "../create-headless-app";
import {createMapsightRuntimeScope} from "../runtime/ssr-context";
import type {
	FetchStateSlots,
	FetchTextState,
	HeadlessCreateOptions,
} from "../types";
import {FETCH_TEXT_STATUS_LOADING, setFeatureDetailsUrl} from "./actions";
import {createServerDetailsLoader} from "./server-details";

const BASE_URL = "https://host.example/cms/";

function createStore(createOptions: HeadlessCreateOptions) {
	const {store} = createHeadlessMapsightStore({}, createOptions);
	const details = () =>
		(store.getState().app as FetchStateSlots)[DETAILS_CONTENT_STATE_KEY] as
			FetchTextState | undefined;
	return {
		details,
		request: (url: string) => store.dispatch(setFeatureDetailsUrl(url)),
		load: async (url: string) => {
			store.dispatch(setFeatureDetailsUrl(url));
			await vi.waitFor(
				() =>
					expect(details()?.status).not.toBe(
						FETCH_TEXT_STATUS_LOADING,
					),
				{timeout: 3000},
			);
			return details();
		},
	};
}

function stubFetch() {
	const fetch = vi.fn((_url: string) =>
		Promise.resolve(new Response("<p>Open daily</p>")),
	);
	vi.stubGlobal("fetch", fetch);
	return fetch;
}

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe("addresses of feature details on the server", () => {
	it.each([
		["/poi/1.html", "https://host.example/cms/poi/1.html"],
		["https://host.example/1.html", "https://host.example/1.html"],
		["HTTPS://HOST.example:443/1.html", "https://host.example/1.html"],
		["https://data.example:8443/1", "https://data.example:8443/1"],
		["https://münchen.example/1", "https://xn--mnchen-3ya.example/1"],
		["https://xn--strae-oqa.example/", "https://xn--strae-oqa.example/"],
	])("loads %s", async (url, target) => {
		const fetch = stubFetch();
		const {load} = createStore({
			baseUrl: BASE_URL,
			detailsUrlOrigins: [
				"https://data.example:8443",
				"https://MÜNCHEN.example/",
				"https://straße.example",
			],
		});

		expect(await load(url)).toMatchObject({
			url,
			status: "success",
			data: "<p>Open daily</p>",
		});
		expect(fetch.mock.calls.map(([target]) => target)).toEqual([target]);
	});

	it.each([
		"https://other.example/1.html",
		"https://sub.host.example/1.html",
		"https://host.example.other.example/1.html",
		"https://host.example./1.html",
		"https://host.example:8443/1.html",
		"http://host.example/1.html",
		"https://data.example/1.html",
		"https://host.example@other.example/1.html",
		"https://user:password@host.example/1.html",
		"https://user@host.example/1.html",
		"//host.example/1.html",
		"//other.example/1.html",
		"/\\other.example/1.html",
		"/\t/other.example/1.html",
		"\\\\other.example/1.html",
		"https:\\\\other.example/1.html",
		"poi/1.html",
		"?poi=1",
		"https://",
	])("leaves %j to the browser", (url) => {
		vi.spyOn(console, "warn").mockImplementation(() => {});
		const fetch = stubFetch();
		const {details, request} = createStore({
			baseUrl: BASE_URL,
			detailsUrlOrigins: ["https://data.example:8443"],
		});

		request(url);

		expect(fetch).not.toHaveBeenCalled();
		expect(details()?.url).toBeUndefined();
	});

	it("needs a base address for addresses that start with a slash", () => {
		vi.spyOn(console, "warn").mockImplementation(() => {});
		const fetch = stubFetch();
		const runtimeScope = createMapsightRuntimeScope();
		createStore({runtimeScope}).request("/poi/1.html");
		expect(fetch).not.toHaveBeenCalled();
	});

	it("uses the base address of the runtime scope after setup", async () => {
		const fetch = stubFetch();
		const runtimeScope = createMapsightRuntimeScope({
			siteConfig: {baseUrl: "https://scope.example"},
		});
		await createStore({runtimeScope}).load("/poi/1.html");
		expect(fetch.mock.calls[0]?.[0]).toBe(
			"https://scope.example/poi/1.html",
		);
	});

	it("can allow all origins, but no user names", async () => {
		vi.spyOn(console, "warn").mockImplementation(() => {});
		const fetch = stubFetch();
		const {load, request} = createStore({
			baseUrl: BASE_URL,
			dangerouslyAllowAnyDetailsUrlOrigin: true,
		});
		request("https://user:password@any.example/1.html");
		expect(fetch).not.toHaveBeenCalled();
		expect(await load("http://any.example/1.html")).toMatchObject({
			status: "success",
		});
	});

	it("drops the details of the previous feature", async () => {
		vi.spyOn(console, "warn").mockImplementation(() => {});
		stubFetch();
		const {details, load, request} = createStore({baseUrl: BASE_URL});
		await load("/poi/1.html");
		request("https://previous.example/2.html");
		expect(details()).toMatchObject({url: null, status: null, data: null});
	});

	it("names the origin and the option once", () => {
		const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
		stubFetch();
		const {request} = createStore({baseUrl: BASE_URL});
		request("https://named.example/1.html?token=1");
		request("https://named.example/2.html");
		expect(warn).toHaveBeenCalledOnce();
		expect(warn).toHaveBeenCalledWith(
			expect.stringMatching(
				/https:\/\/named\.example,.*createOptions\.detailsUrlOrigins/,
			),
		);
	});

	it.each([
		"*",
		"https://*.wild.example",
		"path.example",
		"https://path.example/details",
		"https://user@path.example",
		"ftp://path.example",
	])("ignores %j in detailsUrlOrigins", (entry) => {
		const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
		const fetch = stubFetch();
		createStore({baseUrl: BASE_URL, detailsUrlOrigins: [entry]}).request(
			"https://path.example/details/1.html",
		);
		expect(warn).toHaveBeenCalledWith(
			expect.stringContaining(`ignoring "${entry}"`),
		);
		expect(fetch).not.toHaveBeenCalled();
	});

	it("does not apply in browsers", async () => {
		vi.stubGlobal("window", {});
		const fetch = stubFetch();
		const {load} = createStore({baseUrl: BASE_URL});
		await load("https://other.example/1.html");
		await load("poi/1.html");
		expect(fetch.mock.calls).toEqual([
			["https://other.example/1.html"],
			["poi/1.html"],
		]);
	});
});

describe("responses with feature details on the server", () => {
	const servers: http.Server[] = [];
	const requests: string[] = [];
	const closed: string[] = [];
	let host: string;
	let other: string;

	async function listen(listener: http.RequestListener) {
		const server = http.createServer((request, response) => {
			requests.push(request.url!);
			response.on("close", () => {
				if (!response.writableFinished) closed.push(request.url!);
			});
			listener(request, response);
		});
		servers.push(server);
		await new Promise<void>((resolve) => {
			server.listen(0, "127.0.0.1", resolve);
		});
		return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
	}

	beforeAll(async () => {
		other = await listen((_request, response) => {
			response.end("<p>Other</p>");
		});
		host = await listen((request, response) => {
			const redirect = (status: number, location: string) => {
				response.writeHead(status, {Location: location});
				response.end("moved");
			};
			switch (request.url) {
				case "/text":
					response.end("<p>Geöffnet</p>");
					return;
				case "/split": {
					const bytes = Buffer.from("<p>Geöffnet</p>");
					response.write(bytes.subarray(0, 6));
					setImmediate(() => response.end(bytes.subarray(6)));
					return;
				}
				case "/empty":
					response.writeHead(204).end();
					return;
				case "/moved":
					redirect(302, "/dir/moved");
					return;
				case "/dir/moved":
					redirect(308, "../text");
					return;
				case "/to-other":
					redirect(301, `${other}/secret`);
					return;
				case "/to-file":
					redirect(302, "file:///etc/hostname");
					return;
				case "/loop":
					redirect(302, "/loop");
					return;
				case "/large": {
					const write = () => {
						while (!response.destroyed) {
							if (!response.write("x".repeat(64 * 1024))) {
								response.once("drain", write);
								return;
							}
						}
					};
					write();
					return;
				}
				case "/compressed":
					response.setHeader("Content-Encoding", "gzip");
					response.end(gzipSync("x".repeat(2 * 1024 * 1024)));
					return;
				case "/unfinished-redirect":
					response.writeHead(302, {Location: "/after-redirect"});
					response.write("moved");
					return;
				case "/after-redirect":
					void vi
						.waitUntil(() =>
							closed.includes("/unfinished-redirect"),
						)
						.then(() => response.end("<p>Geöffnet</p>"));
					return;
				case "/never":
					return;
				case "/unfinished":
					response.write("<p>");
					return;
				default:
					response.writeHead(404).end("missing");
			}
		});
	});

	afterEach(() => {
		requests.length = 0;
		closed.length = 0;
	});

	afterAll(() => {
		for (const server of servers) {
			server.closeAllConnections();
			server.close();
		}
	});

	it.each([
		"/text",
		"/split",
		"/moved",
		// Its target only answers when the first connection is closed.
		"/unfinished-redirect",
	])("reads %s", async (path) => {
		const {load} = createStore({baseUrl: host});
		expect(await load(path)).toMatchObject({
			url: path,
			status: "success",
			data: "<p>Geöffnet</p>",
		});
	});

	it("keeps an empty document and an HTTP error", async () => {
		const {load} = createStore({baseUrl: host});
		expect(await load("/empty")).toMatchObject({
			status: "success",
			data: "",
		});
		const missing = await load("/missing");
		expect(missing?.status).toBe("error");
		expect(String(missing?.error)).toContain("HTTP 404");
	});

	it("checks the target of a redirect", async () => {
		const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
		const {load} = createStore({baseUrl: host});
		expect(await load("/to-other")).toMatchObject({url: null, data: null});
		expect(await load("/to-file")).toMatchObject({url: null, data: null});
		expect(requests).toEqual(["/to-other", "/to-file"]);
		expect(warn).toHaveBeenCalledWith(expect.stringContaining(other));

		const allowing = createStore({
			baseUrl: host,
			detailsUrlOrigins: [other],
		});
		expect(await allowing.load("/to-other")).toMatchObject({
			status: "success",
			data: "<p>Other</p>",
		});
	});

	it("follows a limited number of redirects", async () => {
		const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
		const {load} = createStore({
			baseUrl: host,
			dangerouslyAllowAnyDetailsUrlOrigin: true,
		});
		expect(await load("/loop")).toMatchObject({url: null, status: null});
		expect(requests).toHaveLength(6);
		expect(warn).toHaveBeenCalledWith(
			expect.stringContaining("more than 5 redirects"),
		);
	});

	it("stops reading a large document", async () => {
		const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
		const {load} = createStore({baseUrl: host});
		expect(await load("/large")).toMatchObject({url: null, data: null});
		await vi.waitFor(() => expect(closed).toEqual(["/large"]));
		expect(warn).toHaveBeenCalledWith(
			expect.stringContaining("more than 1048576 bytes"),
		);
	});

	it("limits the size after decompression", async () => {
		vi.spyOn(console, "warn").mockImplementation(() => {});
		const {load} = createStore({baseUrl: host});
		expect(await load("/compressed")).toMatchObject({
			url: null,
			data: null,
		});
	});

	it.each(["/never", "/unfinished"])(
		"stops loading %s with the render",
		async (path) => {
			const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
			const render = new AbortController();
			const loadDetails = createServerDetailsLoader(() => host);
			const details = loadDetails(path, render.signal)?.();
			await vi.waitUntil(() => requests.includes(path));
			render.abort();
			expect(await details).toBeUndefined();
			await vi.waitUntil(() => closed.includes(path));
			expect(loadDetails(path, render.signal)).toBeUndefined();
			expect(warn).not.toHaveBeenCalled();
		},
	);

	it.each(["/never", "/unfinished"])("gives up on %s", async (path) => {
		vi.spyOn(console, "warn").mockImplementation(() => {});
		vi.useFakeTimers({toFake: ["setTimeout", "clearTimeout"]});
		const {details, request} = createStore({baseUrl: host});
		request(path);
		await vi.waitUntil(() => requests.includes(path));
		vi.advanceTimersByTime(9_999);
		expect(details()?.status).toBe("loading");
		vi.advanceTimersByTime(1);
		await vi.waitUntil(() => details()?.status !== "loading");
		expect(details()).toMatchObject({url: null, status: null, data: null});
		await vi.waitUntil(() => closed.includes(path));
	});

	it("leaves no timer behind", async () => {
		vi.useFakeTimers({toFake: ["setTimeout", "clearTimeout"]});
		const {details, request} = createStore({baseUrl: host});
		request("/text");
		expect(vi.getTimerCount()).toBe(1);
		await vi.waitUntil(() => details()?.status === "success");
		expect(vi.getTimerCount()).toBe(0);
	});
});
