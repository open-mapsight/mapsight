/**
 * Defence-in-depth egress guard installed inside isolated render workers.
 *
 * - `fetch` only permits exact allowlisted `http(s)` origins without
 *   credentials or query strings, optional pathname regex patterns, and
 *   `redirect: "error"`.
 * - `net.Socket.prototype.connect` rejects Unix sockets and any TCP
 *   `(host, port)` endpoint not derived from `allowedOrigins`.
 */
import net from "node:net";

export type WorkerEgressStats = {
	allowed: number;
	blocked: number;
};

export type WorkerEgressGuardOptions = {
	allowedOrigins: readonly string[];
	allowedPathPatterns?: readonly RegExp[];
};

const stats: WorkerEgressStats = {allowed: 0, blocked: 0};

function normalizeHost(host: string): string {
	return host.replace(/^\[|\]$/g, "").toLowerCase();
}

function block(reason: string): never {
	stats.blocked += 1;
	throw new TypeError(
		`@mapsight/ol-bitmap egress blocked: ${reason.slice(0, 120)}`,
	);
}

function extractConnectTarget(args: unknown[]): {
	host?: string;
	isPipe: boolean;
	port?: number;
} {
	const first = args[0];
	const normalized: unknown = Array.isArray(first) ? first[0] : first;
	if (typeof normalized === "object" && normalized !== null) {
		const opts = normalized as {
			host?: string;
			path?: string;
			port?: number | string;
		};
		if (typeof opts.path === "string") {
			return {isPipe: true};
		}
		const port = opts.port !== undefined ? Number(opts.port) : undefined;
		return {
			isPipe: false,
			host:
				typeof opts.host === "string"
					? normalizeHost(opts.host)
					: "localhost",
			port:
				port !== undefined && Number.isFinite(port) ? port : undefined,
		};
	}
	if (typeof normalized === "string" && !/^\d+$/.test(normalized)) {
		return {isPipe: true};
	}
	const port = Number(normalized);
	const host =
		typeof args[1] === "string" ? normalizeHost(args[1]) : "localhost";
	return {
		isPipe: false,
		host,
		port: Number.isFinite(port) ? port : undefined,
	};
}

export function installWorkerEgressGuard(
	options: WorkerEgressGuardOptions,
): void {
	const allow = new Set<string>();
	const allowEndpoints = new Set<string>();
	for (const origin of options.allowedOrigins) {
		const parsed = new URL(origin);
		allow.add(parsed.origin);
		const host = normalizeHost(parsed.hostname);
		const port =
			parsed.port !== ""
				? Number(parsed.port)
				: parsed.protocol === "https:"
					? 443
					: 80;
		allowEndpoints.add(`${host}:${port}`);
	}

	const pathPatterns = [...(options.allowedPathPatterns ?? [])];
	const realFetch = globalThis.fetch.bind(globalThis);

	globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
		const href =
			typeof input === "string"
				? input
				: input instanceof URL
					? input.href
					: input.url;
		let url: URL;
		try {
			url = new URL(href);
		} catch {
			return block(`unparseable:${href}`);
		}
		if (
			(url.protocol === "http:" || url.protocol === "https:") &&
			allow.has(url.origin) &&
			url.username === "" &&
			url.password === "" &&
			!url.href.includes("?") &&
			(pathPatterns.length === 0 ||
				pathPatterns.some((pattern) => pattern.test(url.pathname)))
		) {
			stats.allowed += 1;
			return realFetch(input, {...init, redirect: "error"});
		}
		return block(`${url.origin}${url.pathname}`);
	};

	const socketProto = net.Socket.prototype as unknown as {
		connect: (this: net.Socket, ...args: unknown[]) => net.Socket;
	};
	const originalConnect = socketProto.connect;
	socketProto.connect = function guardedConnect(
		this: net.Socket,
		...args: unknown[]
	) {
		const target = extractConnectTarget(args);
		if (target.isPipe) {
			return block("unix-socket");
		}
		if (
			target.host === undefined ||
			target.port === undefined ||
			!allowEndpoints.has(`${target.host}:${target.port}`)
		) {
			return block(`tcp:${target.host ?? "?"}:${target.port ?? "?"}`);
		}
		return originalConnect.apply(this, args);
	};
}

export function egressStats(): WorkerEgressStats {
	return {...stats};
}
