import {lookup as resolve} from "node:dns";
import {
	type IncomingHttpHeaders,
	type IncomingMessage,
	request as requestHttp,
} from "node:http";
import {request as requestHttps} from "node:https";
import {createRequire} from "node:module";
import {BlockList, type LookupFunction, isIP} from "node:net";
import {pipeline} from "node:stream";
import {createBrotliDecompress, createGunzip, createInflate} from "node:zlib";

export const {version} = createRequire(import.meta.url)("../package.json") as {
	version: string;
};

export interface Loaded {
	/** Address after redirects. */
	url: URL;
	status: number;
	headers: IncomingHttpHeaders;
	body: Buffer;
}

export interface LoadOptions {
	/** Also load addresses of this computer and its network. */
	allowPrivate?: boolean | undefined;
	/** Sent as `Origin`, so that servers answer as they would for a module from another origin. */
	origin?: string | undefined;
}

/** The address could not be loaded. The message is meant for the user. */
export class LoadError extends Error {}

const MAX_BYTES = 10_000_000;
const MAX_REDIRECTS = 5;
const TIMEOUT_MS = 15_000;

const DECODERS: Record<string, () => NodeJS.ReadWriteStream> = {
	br: createBrotliDecompress,
	deflate: createInflate,
	gzip: createGunzip,
};

/** Loads an address. By default only public ones: whoever names the address may not be who runs this. */
export async function load(
	address: URL,
	options: LoadOptions = {},
): Promise<Loaded> {
	const signal = AbortSignal.timeout(TIMEOUT_MS);
	let url = address;
	try {
		for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects++) {
			const loaded = await loadOnce(url, options, signal);
			const {location} = loaded.headers;
			if (loaded.status < 300 || loaded.status > 399 || !location) {
				return loaded;
			}
			url = new URL(location, url);
		}
	} catch (error) {
		if (error instanceof LoadError) {
			throw error;
		}
		const reason = signal.aborted
			? `no complete answer within ${TIMEOUT_MS / 1000} seconds`
			: error instanceof Error
				? error.message
				: String(error);
		throw new LoadError(`Could not load ${address.href}: ${reason}`, {
			cause: error,
		});
	}
	throw new LoadError(`${address.href} redirects too often`);
}

async function loadOnce(
	url: URL,
	{allowPrivate, origin}: LoadOptions,
	signal: AbortSignal,
): Promise<Loaded> {
	if (!["http:", "https:"].includes(url.protocol)) {
		throw new LoadError("Only http and https addresses can be loaded");
	}
	const host = url.hostname.replace(/^\[|\]$/g, "");
	// `lookup` is not called for IP addresses.
	if (!allowPrivate && isIP(host) && !isPublicAddress(host)) {
		throw privateAddress(host);
	}

	const response = await new Promise<IncomingMessage>(
		(onResponse, onError) => {
			const request =
				url.protocol === "https:" ? requestHttps : requestHttp;
			request(
				url,
				{
					agent: false,
					headers: {
						accept: "*/*",
						"accept-encoding": "identity",
						"user-agent": `mapsight-verify/${version} (+https://github.com/open-mapsight/mapsight)`,
						...(origin && {origin}),
					},
					signal,
					...(!allowPrivate && {lookup: lookupPublic}),
				},
				onResponse,
			)
				.on("error", onError)
				.end();
		},
	);

	const encoding = response.headers["content-encoding"] ?? "identity";
	const decoder = DECODERS[encoding];
	if (!decoder && encoding !== "identity") {
		response.destroy();
		throw new LoadError(`${url.href} uses an unknown compression`);
	}
	const stream = decoder
		? // The reader below gets the error, so the callback has nothing to do.
			pipeline(response, decoder(), () => {})
		: response;
	const chunks: Buffer[] = [];
	let size = 0;
	for await (const chunk of stream as AsyncIterable<Buffer>) {
		size += chunk.length;
		if (size > MAX_BYTES) {
			throw new LoadError(
				`${url.href} is larger than ${MAX_BYTES / 1_000_000} MB`,
			);
		}
		chunks.push(chunk);
	}
	return {
		url,
		status: response.statusCode ?? 0,
		headers: response.headers,
		body: Buffer.concat(chunks),
	};
}

/** Resolves a name for the connection itself, so the checked address is the one that gets used. */
const lookupPublic: LookupFunction = (hostname, options, callback) => {
	resolve(hostname, {...options, all: true}, (error, addresses) => {
		if (error) {
			callback(error, []);
		} else if (!addresses.every(({address}) => isPublicAddress(address))) {
			callback(privateAddress(hostname), []);
		} else if (options.all) {
			callback(null, addresses);
		} else {
			callback(null, addresses[0]!.address, addresses[0]!.family);
		}
	});
};

function privateAddress(host: string): LoadError {
	return new LoadError(
		`${host} is an address in a private network. Start mapsight-verify with --allow-private to check local servers`,
	);
}

/** Ranges with a special purpose, from the IANA registries. */
const reserved = new BlockList();
for (const [network, prefix] of [
	["0.0.0.0", 8],
	["10.0.0.0", 8],
	["100.64.0.0", 10],
	["127.0.0.0", 8],
	["169.254.0.0", 16],
	["172.16.0.0", 12],
	["192.0.0.0", 24],
	["192.0.2.0", 24],
	["192.88.99.0", 24],
	["192.168.0.0", 16],
	["198.18.0.0", 15],
	["198.51.100.0", 24],
	["203.0.113.0", 24],
	["224.0.0.0", 3],
] as const) {
	reserved.addSubnet(network, prefix, "ipv4");
}
for (const [network, prefix] of [
	["2001::", 23],
	["2001:db8::", 32],
	["2002::", 16],
	["3fff::", 20],
] as const) {
	reserved.addSubnet(network, prefix, "ipv6");
}
const globalUnicast = new BlockList();
globalUnicast.addSubnet("2000::", 3, "ipv6");

export function isPublicAddress(address: string): boolean {
	return isIP(address) === 6
		? globalUnicast.check(address, "ipv6") &&
				!reserved.check(address, "ipv6")
		: isIP(address) === 4 && !reserved.check(address, "ipv4");
}
