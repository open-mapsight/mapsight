import {createHash} from "node:crypto";

/** What the browser wants to do. Each kind has its own fallback directives. */
export type Kind = keyof typeof DIRECTIVES;

const DIRECTIVES = {
	// Decides about eval().
	"script-src": ["script-src", "default-src"],
	"script-src-elem": ["script-src-elem", "script-src", "default-src"],
	"script-src-attr": ["script-src-attr", "script-src", "default-src"],
	"style-src-elem": ["style-src-elem", "style-src", "default-src"],
	"img-src": ["img-src", "default-src"],
	"connect-src": ["connect-src", "default-src"],
} as const;

export type Policy = Map<string, string[]>;

/** Reads a `Content-Security-Policy` header. It can hold several policies, separated by commas. */
export function parseHeader(value: string): Policy[] {
	return value
		.split(",")
		.map(parsePolicy)
		.filter((policy) => policy.size > 0);
}

/** Reads one policy. If a directive occurs twice, the browser ignores the second one. */
export function parsePolicy(text: string): Policy {
	const policy: Policy = new Map();
	for (const directive of text.split(";")) {
		const [name, ...sources] = directive.trim().split(/\s+/);
		if (name && !policy.has(name.toLowerCase())) {
			policy.set(name.toLowerCase(), sources);
		}
	}
	return policy;
}

/** The directive that decides, or undefined if the policy does not restrict this kind. */
export function decisive(
	policy: Policy,
	kind: Kind,
): {directive: string; sources: string[]} | undefined {
	for (const directive of DIRECTIVES[kind]) {
		const sources = policy.get(directive);
		if (sources) {
			return {directive, sources};
		}
	}
	return undefined;
}

/** May the page load this address? Follows "Should request be blocked" in CSP Level 3. */
export function allowsAddress(
	policy: Policy,
	kind: Kind,
	address: URL,
	{
		page,
		nonce,
		integrity,
	}: {
		page: URL;
		nonce?: string | undefined;
		integrity?: string | undefined;
	},
): boolean {
	const sources = decisive(policy, kind)?.sources;
	if (!sources || hasNonce(sources, nonce)) {
		return true;
	}
	if (kind === "script-src-elem") {
		const hashes = integrityHashes(integrity);
		if (
			hashes.length > 0 &&
			hashes.every((hash) => hasHash(sources, hash))
		) {
			return true;
		}
		if (hasKeyword(sources, "'strict-dynamic'")) {
			return false;
		}
	}
	return sources.some((source) => matchesSource(source, address, page));
}

/** May code or styles that are part of the page text run? Without options: any such code? */
export function allowsInline(
	policy: Policy,
	kind: "script-src-elem" | "script-src-attr" | "style-src-elem",
	{nonce, text}: {nonce?: string | undefined; text?: string | undefined} = {},
): boolean {
	const sources = decisive(policy, kind)?.sources;
	if (!sources || hasNonce(sources, nonce)) {
		return true;
	}
	// A nonce, a hash or 'strict-dynamic' switches 'unsafe-inline' off.
	const overridden =
		sources.some((source) =>
			/^'(?:nonce|sha256|sha384|sha512)-/i.test(source),
		) ||
		(kind !== "style-src-elem" && hasKeyword(sources, "'strict-dynamic'"));
	if (!overridden && hasKeyword(sources, "'unsafe-inline'")) {
		return true;
	}
	return (
		text !== undefined &&
		["sha256", "sha384", "sha512"].some((algorithm) =>
			hasHash(
				sources,
				`${algorithm}-${createHash(algorithm).update(text).digest("base64")}`,
			),
		)
	);
}

export function hasKeyword(sources: string[], keyword: string): boolean {
	return sources.some((source) => source.toLowerCase() === keyword);
}

/** The nonces a policy accepts. */
export function noncesOf(policy: Policy, kind: Kind): string[] {
	return (decisive(policy, kind)?.sources ?? [])
		.map((source) => /^'nonce-(.+)'$/i.exec(source)?.[1])
		.filter((nonce) => nonce !== undefined);
}

/** The valid `algorithm-hash` entries of an `integrity` attribute. Browsers ignore everything else. */
export function integrityHashes(integrity = ""): string[] {
	return integrity
		.split(/\s+/)
		.map((entry) => entry.split("?")[0]!)
		.filter((entry) => /^sha(?:256|384|512)-[\w+/-]+=*$/.test(entry));
}

function hasNonce(sources: string[], nonce: string | undefined): boolean {
	return !!nonce && sources.includes(`'nonce-${nonce}'`);
}

function hasHash(sources: string[], hash: string): boolean {
	// Policies may use the URL-safe alphabet.
	const normalize = (value: string) => {
		const [algorithm, ...rest] = value.split("-");
		return `${algorithm!.toLowerCase()}-${rest.join("+").replaceAll("_", "/")}`;
	};
	return sources.some(
		(source) =>
			/^'sha\d+-.+'$/i.test(source) &&
			normalize(source.slice(1, -1)) === normalize(hash),
	);
}

function matchesSource(source: string, address: URL, page: URL): boolean {
	const scheme = address.protocol.slice(0, -1);
	const pageScheme = page.protocol.slice(0, -1);

	if (source === "*") {
		return ["http", "https"].includes(scheme) || scheme === pageScheme;
	}
	if (source.toLowerCase() === "'self'") {
		// blob: and data: addresses have no host, so 'self' never includes them.
		return (
			address.hostname === page.hostname &&
			address.port === page.port &&
			matchesScheme(pageScheme, scheme)
		);
	}

	const schemeSource = /^([a-z][a-z\d+.-]*):$/i.exec(source);
	if (schemeSource) {
		return matchesScheme(schemeSource[1]!.toLowerCase(), scheme);
	}

	const hostSource =
		/^(?:([a-z][a-z\d+.-]*):\/\/)?((?:\*\.)?[\w.-]+|\*)(?::(\d+|\*))?(\/[^?#]*)?$/i.exec(
			source,
		);
	if (!hostSource || !address.hostname) {
		return false;
	}
	const [, onlyScheme, host, port, path] = hostSource;
	return (
		matchesScheme(onlyScheme?.toLowerCase() ?? pageScheme, scheme) &&
		matchesHost(host!.toLowerCase(), address.hostname) &&
		matchesPort(port, address) &&
		matchesPath(path, address.pathname)
	);
}

/** An allowed insecure scheme includes its secure version. */
function matchesScheme(allowed: string, actual: string): boolean {
	return allowed === actual || (allowed === "http" && actual === "https");
}

function matchesHost(allowed: string, actual: string): boolean {
	return (
		allowed === "*" ||
		allowed === actual ||
		(allowed.startsWith("*.") && actual.endsWith(allowed.slice(1)))
	);
}

function matchesPort(allowed: string | undefined, address: URL): boolean {
	// URL leaves the port empty if it is the default one of the scheme.
	const actual =
		address.port || (address.protocol === "https:" ? "443" : "80");
	return allowed === undefined
		? address.port === ""
		: allowed === "*" ||
				allowed === actual ||
				(allowed === "80" && actual === "443");
}

/** A path with a slash at the end allows the whole folder, any other path only that file. */
function matchesPath(allowed: string | undefined, actual: string): boolean {
	if (!allowed || allowed === "/") {
		return true;
	}
	const [allowedPath, actualPath] = [decode(allowed), decode(actual)];
	return allowedPath.endsWith("/")
		? actualPath.startsWith(allowedPath)
		: actualPath === allowedPath;
}

function decode(path: string): string {
	try {
		return decodeURIComponent(path);
	} catch {
		return path;
	}
}
