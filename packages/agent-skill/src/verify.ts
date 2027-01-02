import type {IncomingHttpHeaders} from "node:http";

import {
	type Policy,
	decisive,
	noncesOf,
	parseHeader,
	parsePolicy,
} from "./csp.ts";
import {findEmbed} from "./embed.ts";
import {NestingError, type Page, attr, parsePage} from "./html.ts";
import {LoadError, type Loaded, load} from "./load.ts";
import {mapFiles} from "./rules/embed.ts";
import {RULES} from "./rules/index.ts";
import type {Context, PolicyMode, Rule, Status} from "./rules/types.ts";

export type Input = {
	/** Replaces the policies from the response headers, to try out a policy. */
	csp?: string[] | undefined;
} & (
	| {url: string}
	| {
			html: string;
			/** Address the page will have. */
			baseUrl?: string | undefined;
	  }
);

export interface Options {
	/** Also load addresses of this computer and its network. */
	allowPrivate?: boolean | undefined;
	/** False: do not load scripts and stylesheets of the map. */
	files?: boolean | undefined;
}

export interface Finding {
	rule: string;
	status: Status;
	message: string;
	/** Quoted from the page or its headers. */
	evidence: string[];
	wcag: string[];
	/** Missing if nothing has to change. */
	fix?: string;
	source: string;
}

export interface Report {
	target: string;
	/** Where the page really is. Chosen by the server, so treat it like text from the page. */
	redirectedTo?: string;
	policy: PolicyMode;
	findings: Finding[];
	summary: Record<Status, number>;
	/** What a person has to check on every page with a map. */
	manualChecks: string[];
	notice: string;
}

const ORDER: Status[] = ["fail", "warn", "incomplete", "ok"];

const MANUAL_CHECKS = [
	"Use the page with the keyboard only: reach the map, the list and the details, see the focus all the time, and leave the map again (WCAG 2.1.1, 2.1.2, 2.4.7).",
	"Find a place without the map and get the same information (WCAG 1.1.1).",
	"Use a screen reader: names of map and controls, results of a search or a filter (WCAG 4.1.2, 4.1.3).",
	"Look at contrast: 3:1 for symbols and controls, 4.5:1 for text, and nothing that only differs in colour (WCAG 1.4.1, 1.4.3, 1.4.11).",
	"Zoom to 200 % and reduce the window to a width of 320 pixels (WCAG 1.4.4, 1.4.10).",
	"Move and zoom the map without dragging and without two fingers (WCAG 2.5.1, 2.5.7).",
];

const NOTICE =
	"Automated checks find only some barriers. This report is no proof of conformity with WCAG, EN 301 549 or BITV.";

/** Stands for the unknown address of a snippet or a file. */
const PLACEHOLDER = "https://page.invalid/";

export async function verify(
	input: Input,
	{allowPrivate, files: withFiles = true}: Options = {},
): Promise<Report> {
	const address = parseAddress(
		"url" in input ? input.url : input.baseUrl || PLACEHOLDER,
	);
	const source =
		"url" in input
			? await loadPage(address, allowPrivate)
			: {html: input.html, address};
	const context = createContext(input, source);
	[context.files, context.repeatedNonces] = await Promise.all([
		withFiles && context.addressKnown
			? loadFiles(context, allowPrivate)
			: undefined,
		"url" in input && context.ownPolicy
			? findRepeatedNonces(context, allowPrivate)
			: undefined,
	]);

	const findings = RULES.flatMap((rule) => applyRule(rule, context)).sort(
		(a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status),
	);
	return {
		target:
			"url" in input
				? address.href
				: context.addressKnown
					? `HTML for ${address.href}`
					: "HTML",
		...(context.address.href !== address.href && {
			redirectedTo: context.address.href,
		}),
		policy: context.policyMode,
		findings,
		summary: Object.fromEntries(
			ORDER.map((status) => [
				status,
				findings.filter((finding) => finding.status === status).length,
			]),
		) as Record<Status, number>,
		manualChecks: context.embed.mapAreas.length > 0 ? MANUAL_CHECKS : [],
		notice: NOTICE,
	};
}

interface Source {
	html: string;
	address: URL;
	headers?: IncomingHttpHeaders;
}

function createContext(
	input: Input,
	{html, address, headers}: Source,
): Context {
	const page = parse(html);
	const header = (name: string) => String(headers?.[name] ?? "");
	// Agents like to fill in every option, so an empty list counts as none.
	const replacement = input.csp?.length ? input.csp : undefined;
	const enforced = [
		...(replacement ?? [header("content-security-policy")]).flatMap(
			parseHeader,
		),
		...metaPolicies(page),
	];
	const reporting = replacement
		? []
		: parseHeader(header("content-security-policy-report-only"));
	const policyMode = modeOf(enforced, reporting, {
		known: !!headers || !!replacement,
	});
	return {
		page,
		embed: findEmbed(page),
		address,
		addressKnown: "url" in input || !!input.baseUrl,
		resolve: createResolve(page, address, enforced),
		policies: policyMode === "report-only" ? reporting : enforced,
		policyMode,
		ownPolicy: !replacement,
		cacheControl: header("cache-control"),
	};
}

function parse(html: string): Page {
	try {
		return parsePage(html);
	} catch (error) {
		if (error instanceof NestingError) {
			throw new LoadError(error.message, {cause: error});
		}
		throw error;
	}
}

function modeOf(
	enforced: Policy[],
	reporting: Policy[],
	{known}: {known: boolean},
): PolicyMode {
	// Many sites enforce something small, such as frame-ancestors, and test the rest.
	const restrictsScripts = enforced.some((policy) =>
		decisive(policy, "script-src-elem"),
	);
	if (reporting.length > 0 && !restrictsScripts) {
		return "report-only";
	}
	if (enforced.length > 0) {
		return "enforced";
	}
	return known ? "none" : "unknown";
}

function createResolve(
	page: Page,
	address: URL,
	policies: Policy[],
): Context["resolve"] {
	const upgrade = policies.some((policy) =>
		policy.has("upgrade-insecure-requests"),
	);
	const complete = (text: string, from: URL) => {
		const url = URL.parse(text, from) ?? undefined;
		// Browsers leave the own computer out.
		if (upgrade && url?.protocol === "http:" && !isLocal(url)) {
			url.protocol = "https:";
		}
		return url;
	};
	const baseHref = page.elements
		.filter(({tagName}) => tagName === "base")
		.map((element) => attr(element, "href"))
		.find((href) => href !== undefined);
	const base = (baseHref && complete(baseHref, address)) || address;
	return (text, from = base) => complete(text, from);
}

function isLocal({hostname}: URL): boolean {
	return /^(?:(?:.+\.)?localhost|127\.[\d.]+|\[::1\])$/.test(hostname);
}

function applyRule(
	{id, expects, fix, wcag = [], source, check}: Rule,
	context: Context,
): Finding[] {
	const problems = check(context);
	const common = {rule: id, wcag, source};
	if (problems?.length === 0 && !id.startsWith("a11y/")) {
		return [{...common, status: "ok", message: expects, evidence: []}];
	}
	return (problems ?? []).map(({status, message, evidence = []}) => ({
		...common,
		status,
		message,
		evidence,
		fix,
	}));
}

function parseAddress(address: string): URL {
	const url = URL.parse(address);
	if (!url) {
		throw new LoadError(
			`“${address}” is not a full address like https://…`,
		);
	}
	// Reports get passed on, so they must not contain a password.
	url.username = "";
	url.password = "";
	return url;
}

async function loadPage(
	address: URL,
	allowPrivate: boolean | undefined,
): Promise<Required<Source>> {
	const response = await load(address, {allowPrivate});
	const {url, status, headers} = response;
	// Only the address that was asked for: the server chooses where it redirects to.
	const page =
		url.href === address.href
			? address.href
			: `The page that ${address.href} redirects to`;
	if (status !== 200) {
		throw new LoadError(`${page} answers with status ${status}`);
	}
	const type = headers["content-type"] ?? "text/html";
	if (!/^\s*(?:text\/html|application\/xhtml\+xml)/i.test(type)) {
		throw new LoadError(
			`${page} is not a web page. Its Content-Type has to be text/html`,
		);
	}
	return {html: decode(response), address: url, headers};
}

/** Policies in `<meta>` elements. Browsers only accept them in the head. */
function metaPolicies({elements}: Page): Policy[] {
	return elements
		.filter(
			(element) =>
				element.tagName === "meta" &&
				attr(element, "http-equiv")?.toLowerCase() ===
					"content-security-policy" &&
				element.parentNode?.nodeName === "head",
		)
		.map((element) => parsePolicy(attr(element, "content") ?? ""))
		.filter((policy) => policy.size > 0);
}

async function loadFiles(
	context: Context,
	allowPrivate: boolean | undefined,
): Promise<Map<string, Loaded | LoadError>> {
	const addresses = new Set(
		mapFiles(context).map(({address}) => address.href),
	);
	return new Map(
		await Promise.all(
			[...addresses].map(async (address) => {
				const file = await load(new URL(address), {
					allowPrivate,
					origin: context.address.origin,
				}).catch((error: unknown) => {
					if (error instanceof LoadError) {
						return error;
					}
					throw error;
				});
				return [address, file] as const;
			}),
		),
	);
}

/** Loads the page again and compares. A nonce must never occur twice. */
async function findRepeatedNonces(
	{policies, address}: Context,
	allowPrivate: boolean | undefined,
): Promise<string[] | undefined> {
	const noncesIn = (list: Policy[]) =>
		list.flatMap((policy) => noncesOf(policy, "script-src-elem"));
	const nonces = noncesIn(policies);
	if (nonces.length === 0) {
		return undefined;
	}
	const again = await loadPage(address, allowPrivate).catch(() => undefined);
	if (!again) {
		return undefined;
	}
	const later = noncesIn(createContext({url: address.href}, again).policies);
	return nonces.filter((nonce) => later.includes(nonce));
}

/** Text in the encoding that the header or the page names. */
function decode({headers, body}: Loaded): string {
	const encoding =
		/charset\s*=\s*["']?([\w-]+)/i.exec(
			headers["content-type"] ?? "",
		)?.[1] ??
		/<meta[^>]{0,200}charset\s*=\s*["']?([\w-]+)/i.exec(
			body.subarray(0, 1024).toString("latin1"),
		)?.[1] ??
		"utf-8";
	try {
		return new TextDecoder(encoding).decode(body);
	} catch {
		return body.toString();
	}
}
