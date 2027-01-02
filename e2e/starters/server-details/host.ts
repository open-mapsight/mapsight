import {readFile, rm} from "node:fs/promises";
import http from "node:http";
import {createRequire} from "node:module";
import type {AddressInfo} from "node:net";
import path from "node:path";
import {pathToFileURL} from "node:url";

import type * as RenderModule from "./render";

const root = path.resolve(__dirname, "../../..");
const outDir = path.join(__dirname, "build.local");

const DETAILS = "<p>Open daily from 10 to 18</p>";

type Render = typeof RenderModule.render;
type Vite = {build: (config: object) => Promise<unknown>};

/** Builds the server and the browser part with the Vite of the SPA starter. */
async function buildEmbed(): Promise<Render> {
	const starter = createRequire(
		path.join(root, "starters/mapsight-vite-spa-starter/package.json"),
	);
	const {build} = (await import(
		pathToFileURL(starter.resolve("vite")).href
	)) as Vite;
	const config = {configFile: false, logLevel: "error", root: __dirname};
	await rm(outDir, {recursive: true, force: true});
	await build({
		...config,
		ssr: {noExternal: true},
		build: {ssr: "render.ts", outDir: path.join(outDir, "server")},
	});
	await build({
		...config,
		build: {
			outDir: path.join(outDir, "browser"),
			rolldownOptions: {
				input: path.join(__dirname, "client.ts"),
				output: {entryFileNames: "client.js", codeSplitting: false},
			},
		},
	});
	const file = path.join(outDir, "server/render.mjs");
	const {render} = (await import(
		pathToFileURL(file).href
	)) as typeof RenderModule;
	return render;
}

async function listen(listener: http.RequestListener) {
	const server = http.createServer(listener);
	await new Promise<void>((resolve) => {
		server.listen(0, "127.0.0.1", resolve);
	});
	const {port} = server.address() as AddressInfo;
	return {server, origin: `http://127.0.0.1:${port}`};
}

/**
 * A page that Mapsight renders on the server. The details of its features come
 * from another origin, which answers the server in different ways.
 */
export async function startHost() {
	const render = await buildEmbed();
	const requests: string[] = [];
	let isSourceSilent = false;
	const isFromBrowser = (request: http.IncomingMessage) =>
		request.headers["user-agent"]?.includes("Mozilla");

	const details = await listen((request, response) => {
		const isBrowser = isFromBrowser(request);
		requests.push(`${isBrowser ? "browser" : "server"} ${request.url}`);
		if (request.url === "/never" && !isBrowser) {
			return;
		}
		response.setHeader("Access-Control-Allow-Origin", "*");
		if (request.url === "/large" && !isBrowser) {
			response.write(" ".repeat(2 * 1024 * 1024));
		}
		response.end(DETAILS);
	});

	const page = await listen((request, response) => {
		void (async () => {
			const url = new URL(request.url!, page.origin);
			switch (url.pathname) {
				case "/client.js":
					response.setHeader("Content-Type", "text/javascript");
					response.end(
						await readFile(path.join(outDir, "browser/client.js")),
					);
					return;
				case "/places.geojson":
					if (isSourceSilent && !isFromBrowser(request)) {
						return;
					}
					response.setHeader("Content-Type", "application/json");
					response.end(
						JSON.stringify({
							type: "FeatureCollection",
							features: ["skipped", "never", "large"].map(
								(id, index) => ({
									type: "Feature",
									id,
									// open for a day each, from 1 May
									when: {
										start: `2026-05-0${index + 1}T08:00:00Z`,
										end: `2026-05-0${index + 1}T16:00:00Z`,
									},
									geometry: {
										type: "Point",
										coordinates: [10.53, 52.26],
									},
									properties: {
										name: `Museum ${id}`,
										detailsUrl: `${details.origin}/${id}`,
									},
								}),
							),
						}),
					);
					return;
				case "/": {
					isSourceSilent = url.searchParams.has("silent-source");
					const fragment = await render(
						page.origin,
						url.search,
						url.searchParams.has("listed")
							? {detailsUrlOrigins: [details.origin]}
							: {},
						500,
					);
					response.setHeader("Content-Type", "text/html");
					response.end(
						`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Museums</title><body>${fragment}<script type="module" src="/client.js"></script>`,
					);
					return;
				}
				default:
					response.writeHead(404).end();
			}
		})();
	});

	return {
		origin: page.origin,
		requests,
		close() {
			for (const {server} of [page, details]) {
				server.closeAllConnections();
				server.close();
			}
		},
	};
}
