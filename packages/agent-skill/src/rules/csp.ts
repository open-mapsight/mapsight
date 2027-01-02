import {
	type Kind,
	type Policy,
	allowsAddress,
	allowsInline,
	decisive,
	hasKeyword,
	noncesOf,
} from "../csp.ts";
import {importedAddresses, importedStylesheets, isObject} from "../embed.ts";
import {type Element, attr, describe, quote} from "../html.ts";
import {LoadError} from "../load.ts";
import {type Context, type Problem, type Rule, docs} from "./types.ts";

const source = docs("content-security-policy.md");

/** What a page with any other content could try to load. */
const ANY_BLOB = new URL("blob:https://any.invalid/1");
const ANY_DATA = new URL("data:text/plain,1");
const ANY_SERVER = new URL("https://any.invalid/1");

export const cspRules: Rule[] = [
	{
		id: "csp/policy",
		expects: "An enforced Content Security Policy restricts scripts",
		fix: "To introduce a policy, send it with Content-Security-Policy-Report-Only first. When it reports nothing unexpected, enforce it.",
		source,
		check: ({policies, policyMode}) => {
			switch (policyMode) {
				case "unknown":
					return [
						{
							status: "incomplete",
							message:
								"The policy is unknown, because this input has no response headers. Check the page by its address or pass the policy.",
						},
					];
				case "none":
					return [
						{
							status: "warn",
							message: "The page has no Content Security Policy.",
						},
					];
				case "report-only":
					return [
						{
							status: "warn",
							message:
								"The policy only reports and blocks nothing. The problems below appear once it is enforced.",
						},
					];
				case "enforced":
					return restricts(policies, "script-src-elem")
						? []
						: [
								{
									status: "warn",
									message:
										"The policy does not restrict scripts.",
									evidence: policies.map(show),
								},
							];
			}
		},
	},
	{
		id: "csp/script-unsafe-inline",
		expects: "Scripts cannot run just because they are in the page text",
		fix: "Remove 'unsafe-inline' from the directive for scripts. Start the map with boot.js, or give its inline script a nonce.",
		source,
		check: (context) => {
			if (!restricts(context.policies, "script-src-elem")) {
				return undefined;
			}
			const open = (
				["script-src-elem", "script-src-attr"] as const
			).filter((kind) =>
				context.policies.every((policy) => allowsInline(policy, kind)),
			);
			return open.length === 0
				? []
				: [
						{
							status: severe(context),
							message: open.includes("script-src-elem")
								? "'unsafe-inline' also runs scripts that someone has injected into the page."
								: "'unsafe-inline' also runs event handlers that someone has injected into the page.",
							evidence: decisions(context.policies, open[0]!),
						},
					];
		},
	},
	{
		id: "csp/script-sources",
		expects: "Scripts come from named servers only",
		fix: "Name the servers in script-src. If a map feature needs a blob: worker, allow blob: in worker-src and nowhere else.",
		source,
		check: (context) => {
			if (!restricts(context.policies, "script-src-elem")) {
				return undefined;
			}
			const open = (
				[
					["blob: addresses", ANY_BLOB],
					["data: addresses", ANY_DATA],
					["any server", ANY_SERVER],
				] as const
			).filter(([, address]) =>
				allowsAll(context, "script-src-elem", address),
			);
			return open.length === 0
				? []
				: [
						{
							status: severe(context),
							message: `Scripts may come from ${open.map(([name]) => name).join(", ")}.`,
							evidence: decisions(
								context.policies,
								"script-src-elem",
							),
						},
					];
		},
	},
	{
		id: "csp/script-unsafe-eval",
		expects: "Text cannot be run as code",
		fix: "Remove 'unsafe-eval'. Mapsight works without it. The browser then reports one blocked attempt, in which the Zod library only tests whether eval is allowed.",
		source,
		check: ({policies}) =>
			restricts(policies, "script-src")
				? policies.every((policy) => {
						const found = decisive(policy, "script-src");
						return (
							!found || hasKeyword(found.sources, "'unsafe-eval'")
						);
					})
					? [
							{
								status: "warn",
								message:
									"'unsafe-eval' lets scripts run text as code. Mapsight does not need it.",
								evidence: decisions(policies, "script-src"),
							},
						]
					: []
				: undefined,
	},
	{
		id: "csp/style-unsafe-inline",
		expects: "Styles cannot apply just because they are in the page text",
		fix: "Remove 'unsafe-inline' from style-src if the rest of the page does not need it either.",
		source,
		check: ({policies}) =>
			restricts(policies, "style-src-elem")
				? policies.every((policy) =>
						allowsInline(policy, "style-src-elem"),
					)
					? [
							{
								status: "warn",
								message:
									"'unsafe-inline' allows every style in the page text. Mapsight does not need it.",
								evidence: decisions(policies, "style-src-elem"),
							},
						]
					: []
				: undefined,
	},
	{
		id: "csp/image-blob",
		expects: "Images do not come from blob: addresses",
		fix: "Remove blob: from img-src and look whether all symbols are still there. If not, update @mapsight/traffic-style: versions up to 5.10.2 need blob:, so keep it until there is a newer one. Also keep it for a tileLoadFunction of your own.",
		source,
		check: (context) =>
			restricts(context.policies, "img-src")
				? allowsAll(context, "img-src", ANY_BLOB)
					? [
							{
								status: "warn",
								message:
									"blob: images are allowed. Mapsight itself does not need them.",
								evidence: decisions(
									context.policies,
									"img-src",
								),
							},
						]
					: []
				: undefined,
	},
	{
		id: "csp/image-data",
		expects: "Map symbols are allowed as data: images",
		fix: "Add data: to img-src. Mapsight draws symbols such as `museum` in the browser and shows them as data: images.",
		source,
		check: (context) =>
			hasEmbed(context) && restricts(context.policies, "img-src")
				? allowsAll(context, "img-src", ANY_DATA)
					? []
					: [
							{
								status: "warn",
								message:
									"The policy blocks data: images, so symbols on the map can be missing.",
								evidence: decisions(
									context.policies,
									"img-src",
								),
							},
						]
				: undefined,
	},
	{
		id: "csp/inline-script",
		expects: "The policy allows the inline script that starts the map",
		fix: "Use boot.js with a JSON data block, then the page needs no inline script. Or give the script a nonce that changes with every response.",
		source,
		check: (context) =>
			context.policies.length > 0 &&
			context.embed.inlineScripts.length > 0
				? context.embed.inlineScripts.flatMap(({element, text}) => {
						const kind = "script-src-elem";
						const nonce = attr(element, "nonce");
						const blocking = context.policies.filter(
							(policy) =>
								!allowsInline(policy, kind, {nonce, text}),
						);
						return blocked(context, {
							blocking,
							kind,
							nonce,
							message:
								"The policy blocks the inline script that starts the map.",
							evidence: [describe(element)],
						});
					})
				: undefined,
	},
	{
		id: "csp/map-files",
		expects: "The policy allows all scripts and stylesheets of the map",
		fix: "Allow the whole folder of the map files, with a slash at the end, in script-src and, if the policy has it, in script-src-elem. Do the same in style-src for the stylesheet.",
		source,
		check: (context) => {
			const requests = mapRequests(context);
			return context.policies.length > 0 && requests.length > 0
				? requests.flatMap((request) =>
						blockedRequest(context, request),
					)
				: undefined;
		},
	},
	{
		id: "csp/configured-servers",
		expects:
			"The policy allows the servers in the configuration of the map",
		fix: "Add the server to img-src for tiles and images, or to connect-src for GeoJSON, vector tiles and search. Plain links need no permission.",
		source,
		check: (context) => {
			const addresses = configuredAddresses(context);
			if (context.policies.length === 0 || addresses.length === 0) {
				return undefined;
			}
			return addresses
				.filter(
					(address) =>
						// Without an address, the page could be on this very server.
						!allowsAll(context, "img-src", address) &&
						!allowsAll(context, "connect-src", address) &&
						(context.addressKnown ||
							!allowsAll(
								{...context, address},
								"connect-src",
								address,
							)),
				)
				.map((address) => ({
					status: "warn",
					message: "The map may not load anything from this server.",
					evidence: [
						quote(address.href),
						...decisions(context.policies, "img-src"),
						...decisions(context.policies, "connect-src"),
					],
				}));
		},
	},
	{
		id: "csp/nonce",
		expects: "Every response has a new nonce",
		fix: "Create the nonce for each response and keep shared caches from storing the page (Cache-Control: private or no-store). Pages that have to be cached work with boot.js and without a nonce.",
		source,
		check: ({policies, repeatedNonces, cacheControl = ""}) => {
			if (
				!repeatedNonces ||
				!policies.some(
					(policy) => noncesOf(policy, "script-src-elem").length > 0,
				)
			) {
				return undefined;
			}
			if (repeatedNonces.length > 0) {
				return [
					{
						status: "fail",
						message:
							"Two responses had the same nonce. Anyone can look it up and use it for an injected script.",
						evidence: repeatedNonces.map((nonce) => quote(nonce)),
					},
				];
			}
			return /\b(?:public|s-maxage=[1-9])/i.test(cacheControl) &&
				!/\b(?:private|no-store|no-cache)\b/i.test(cacheControl)
				? [
						{
							status: "warn",
							message:
								"Shared caches may store the page and would then send the same nonce to everyone.",
							evidence: [`Cache-Control: ${quote(cacheControl)}`],
						},
					]
				: [];
		},
	},
];

interface MapRequest {
	address: URL;
	kind: Kind;
	nonce?: string | undefined;
	integrity?: string | undefined;
	/** Where the address is named. */
	from: string;
	/** `any-file`: the script could not be read, so the address is an example for its folder. */
	type?: "any-file" | "preload";
}

/** Everything the browser requests to start the map, as far as it is known. */
function mapRequests({embed, resolve, files}: Context): MapRequest[] {
	const fromElement = (
		element: Element,
		attribute: string,
		kind: Kind,
	): MapRequest[] => {
		const address = resolve(attr(element, attribute) ?? "");
		return address
			? [
					{
						address,
						kind,
						nonce: attr(element, "nonce"),
						integrity: attr(element, "integrity"),
						from: describe(element),
					},
				]
			: [];
	};

	const scripts = [
		...embed.bootScripts.flatMap((element) =>
			fromElement(element, "src", "script-src-elem"),
		),
		...embed.inlineScripts.flatMap(({element, text}) =>
			importedAddresses(text)
				.flatMap((address) => resolve(address) ?? [])
				.map((address): MapRequest => ({
					address,
					kind: "script-src-elem",
					nonce: attr(element, "nonce"),
					from: describe(element),
				})),
		),
	];
	const stylesheets = embed.stylesheets.flatMap((element) =>
		fromElement(element, "href", "style-src-elem"),
	);

	// Imported scripts keep the nonce, but have no `integrity`. Stylesheets pass nothing on.
	const imported = [...scripts, ...stylesheets].flatMap(
		({address, kind, nonce}): MapRequest[] => {
			const isScript = kind === "script-src-elem";
			const file = files?.get(address.href);
			const request = {
				kind,
				nonce: isScript ? nonce : undefined,
				from: `in ${address.href}`,
			};
			if (!file || file instanceof LoadError) {
				return isScript
					? [
							{
								...request,
								address: new URL("any-file.js", address),
								type: "any-file",
							},
						]
					: [];
			}
			const text = file.body.toString();
			return (isScript ? importedAddresses : importedStylesheets)(text)
				.flatMap((found) => resolve(found, file.url) ?? [])
				.map((found) => ({...request, address: found}));
		},
	);

	return [
		...scripts,
		...stylesheets,
		...imported,
		...embed.preloads.flatMap((element) =>
			fromElement(element, "href", "script-src-elem").map(
				(request): MapRequest => ({...request, type: "preload"}),
			),
		),
	];
}

function blockedRequest(context: Context, request: MapRequest): Problem[] {
	const {address, kind, nonce, integrity, from, type} = request;
	const blockingFor = (page: URL) =>
		context.policies.filter(
			(policy) =>
				!allowsAddress(policy, kind, address, {page, nonce, integrity}),
		);
	const blocking = blockingFor(context.address);
	const evidence = [quote(address.href), from];
	if (
		blocking.length > 0 &&
		!context.addressKnown &&
		blockingFor(address).length === 0
	) {
		return [
			{
				status: "incomplete",
				message:
					"The policy only allows this file if it is on the server of the page. Pass the address of the page to check this.",
				evidence: [...evidence, ...decisions(blocking, kind)],
			},
		];
	}
	return blocked(context, {
		blocking,
		kind,
		nonce,
		...(type && {status: "warn"}),
		message:
			type === "preload"
				? "The policy blocks this preload. If the script has a nonce, the link needs it, too."
				: type === "any-file"
					? "The policy does not allow other files next to this script, but map scripts usually load more from there."
					: "The policy blocks this file of the map.",
		evidence,
	});
}

/** One problem if any policy blocks the request or the script. */
function blocked(
	context: Context,
	{
		blocking,
		kind,
		nonce,
		status = severe(context),
		message,
		evidence,
	}: {
		blocking: Policy[];
		kind: Kind;
		nonce: string | undefined;
		status?: Problem["status"];
		message: string;
		evidence: string[];
	},
): Problem[] {
	if (blocking.length === 0) {
		return [];
	}
	const nonceFromElsewhere =
		nonce !== undefined &&
		!context.ownPolicy &&
		blocking.every((policy) => noncesOf(policy, kind).length > 0);
	return [
		{
			status: nonceFromElsewhere ? "incomplete" : status,
			message: nonceFromElsewhere
				? "This policy is not from the response with the page, so the nonces cannot match. Check the page by its address."
				: message,
			evidence: [...evidence, ...decisions(blocking, kind)],
		},
	];
}

/** Full addresses in data blocks and inline scripts. Placeholders like `{z}` become a number. */
function configuredAddresses({embed, resolve}: Context): URL[] {
	const values: string[] = [];
	const collect = (value: unknown) => {
		if (typeof value === "string") {
			values.push(value);
		} else if (typeof value === "object" && value !== null) {
			Object.values(value).forEach(collect);
		}
	};
	for (const {data} of embed.blocks) {
		collect(isObject(data) ? data.config : undefined);
	}
	for (const {text} of embed.inlineScripts) {
		const imports = new Set(importedAddresses(text));
		values.push(
			...[...text.matchAll(/["'`](https?:\/\/[^"'`\s]{1,2000})["'`]/g)]
				.map((match) => match[1]!)
				.filter((address) => !imports.has(address)),
		);
	}
	const addresses = values
		.filter((value) => /^(?:https?:)?\/\/[^/\s]/i.test(value))
		.flatMap((value) => resolve(value.replace(/\{[^{}]*\}/g, "0")) ?? []);
	// One address per server is enough.
	return [
		...new Map(
			addresses.map((address) => [address.origin, address]),
		).values(),
	];
}

function hasEmbed({embed}: Context): boolean {
	return embed.blocks.length > 0 || embed.inlineScripts.length > 0;
}

function restricts(policies: Policy[], kind: Kind): boolean {
	return policies.some((policy) => decisive(policy, kind));
}

/** Several policies apply together, so all of them have to allow an address. */
function allowsAll(context: Context, kind: Kind, address: URL): boolean {
	const page = context.address;
	return context.policies.every((policy) =>
		allowsAddress(policy, kind, address, {page}),
	);
}

function decisions(policies: Policy[], kind: Kind): string[] {
	return policies.flatMap((policy) => {
		const found = decisive(policy, kind);
		return found
			? quote([found.directive, ...found.sources].join(" "), 300)
			: [];
	});
}

function show(policy: Policy): string {
	return quote(
		[...policy]
			.map(([name, sources]) => [name, ...sources].join(" "))
			.join("; "),
		300,
	);
}

/** A policy that only reports does not break anything yet. */
function severe({policyMode}: Context): "fail" | "warn" {
	return policyMode === "report-only" ? "warn" : "fail";
}
