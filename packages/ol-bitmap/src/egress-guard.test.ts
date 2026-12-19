import http, {type Server, createServer} from "node:http";
import net from "node:net";
import tls from "node:tls";

import {afterAll, afterEach, beforeAll, describe, expect, it} from "vitest";

import {egressStats, installWorkerEgressGuard} from "./egress-guard.ts";

const originalFetch = globalThis.fetch;
const originalSocketConnect = net.Socket.prototype.connect;

async function startLocalServer(): Promise<{
	close: () => Promise<void>;
	connections: () => number;
	hits: () => number;
	origin: string;
	port: number;
}> {
	let connectionCount = 0;
	let requestCount = 0;
	const server: Server = createServer((req, res) => {
		requestCount += 1;
		res.writeHead(200, {"content-type": "text/plain"});
		res.end(`ok:${req.url ?? ""}`);
	});
	server.on("connection", () => {
		connectionCount += 1;
	});
	await new Promise<void>((resolve) => {
		server.listen(0, "127.0.0.1", resolve);
	});
	const port = (server.address() as {port: number}).port;
	return {
		port,
		origin: `http://127.0.0.1:${port}`,
		connections: () => connectionCount,
		hits: () => requestCount,
		close: () =>
			new Promise<void>((resolve, reject) => {
				server.closeAllConnections();
				server.close((error) => (error ? reject(error) : resolve()));
			}),
	};
}

describe("egress-guard", () => {
	let allowedServer: Awaited<ReturnType<typeof startLocalServer>>;
	let blockedServer: Awaited<ReturnType<typeof startLocalServer>>;

	beforeAll(async () => {
		allowedServer = await startLocalServer();
		blockedServer = await startLocalServer();
	});

	afterEach(() => {
		globalThis.fetch = originalFetch;
		net.Socket.prototype.connect = originalSocketConnect;
	});

	afterAll(async () => {
		await Promise.all([allowedServer.close(), blockedServer.close()]);
	});

	it("blocks direct net.connect, tls.connect, http.request, and Unix sockets to disallowed targets while permitting allowed origins", async () => {
		installWorkerEgressGuard({
			allowedOrigins: [allowedServer.origin],
			allowedPathPatterns: [/^\/tiles\/\d+\/\d+\/\d+\.png$/],
		});

		const blockedBefore = egressStats().blocked;
		const allowedBefore = egressStats().allowed;

		// Raw TCP net.connect (options object and positional args) to disallowed port
		expect(() =>
			net.connect({host: "127.0.0.1", port: blockedServer.port}),
		).toThrow(/egress blocked: tcp:127\.0\.0\.1:/);
		expect(() => net.connect(blockedServer.port, "127.0.0.1")).toThrow(
			/egress blocked: tcp:127\.0\.0\.1:/,
		);

		// Unix domain sockets must always be blocked
		expect(() => net.connect("/tmp/mapsight-egress-guard.sock")).toThrow(
			/egress blocked: unix-socket/,
		);

		// Raw TLS socket to disallowed host/port
		expect(() =>
			tls.connect({host: "127.0.0.1", port: blockedServer.port}),
		).toThrow(/egress blocked: tcp:127\.0\.0\.1:/);

		// Node http.request to disallowed origin
		const blockedHttpError = await new Promise<Error | null>((resolve) => {
			try {
				const req = http.request(
					`${blockedServer.origin}/tiles/0/0/0.png`,
					() => resolve(null),
				);
				req.on("error", (error) => resolve(error));
				req.end();
			} catch (error) {
				resolve(error as Error);
			}
		});
		expect(blockedHttpError).toBeInstanceOf(TypeError);
		expect(blockedHttpError?.message).toMatch(/egress blocked/);

		// fetch to disallowed origin, disallowed path, and query strings
		await expect(
			fetch(`${blockedServer.origin}/tiles/0/0/0.png`),
		).rejects.toThrow(/egress blocked/);
		await expect(
			fetch(`${allowedServer.origin}/secret/0/0/0.png`),
		).rejects.toThrow(/egress blocked/);
		await expect(
			fetch(`${allowedServer.origin}/tiles/0/0/0.png?token=1`),
		).rejects.toThrow(/egress blocked/);

		// Disallowed server must never have received a TCP connection or HTTP request
		expect(blockedServer.connections()).toBe(0);
		expect(blockedServer.hits()).toBe(0);
		expect(egressStats().blocked - blockedBefore).toBe(8);

		// Allowed origin succeeds via raw net.connect, http.request, and fetch
		await new Promise<void>((resolve, reject) => {
			const socket = net.connect(
				{host: "127.0.0.1", port: allowedServer.port},
				() => {
					socket.destroy();
					resolve();
				},
			);
			socket.on("error", reject);
		});

		const httpBody = await new Promise<string>((resolve, reject) => {
			const req = http.request(
				`${allowedServer.origin}/tiles/1/2/3.png`,
				(res) => {
					let body = "";
					res.on("data", (chunk: Buffer) => {
						body += chunk.toString("utf8");
					});
					res.on("end", () => resolve(body));
				},
			);
			req.on("error", reject);
			req.end();
		});
		expect(httpBody).toBe("ok:/tiles/1/2/3.png");

		const fetchResponse = await fetch(
			`${allowedServer.origin}/tiles/1/2/3.png`,
		);
		expect(fetchResponse.status).toBe(200);
		expect(await fetchResponse.text()).toBe("ok:/tiles/1/2/3.png");
		expect(egressStats().allowed - allowedBefore).toBe(1);
		expect(blockedServer.connections()).toBe(0);
		expect(blockedServer.hits()).toBe(0);
	});
});
