import {createHash} from "node:crypto";

import {integrityHashes} from "../csp.ts";
import {
	type DataBlock,
	fileName,
	importedAddresses,
	isJsonScript,
	isObject,
} from "../embed.ts";
import {type Element, attr, describe, ownText, quote} from "../html.ts";
import {LoadError, type Loaded} from "../load.ts";
import {type Context, type Problem, type Rule, docs} from "./types.ts";

const markup = docs("embed-markup.md");

export const embedRules: Rule[] = [
	{
		id: "embed/markup",
		expects: "The page tells Mapsight which map to start",
		fix: "Compare the page with the markup in the template. Filters for clean HTML in a CMS often remove <script> elements or data- attributes.",
		source: markup,
		check: ({embed}) => {
			const {blocks, inlineScripts, bootScripts, containers} = embed;
			if (blocks.length > 0 || inlineScripts.length > 0) {
				if (blocks.some(({data}) => data === undefined)) {
					return [];
				}
				const used = new Set([
					...blocks.flatMap(({data}) =>
						isObject(data) ? [data.containerId] : [],
					),
					...inlineScripts.flatMap(({containerIds}) => containerIds),
				]);
				return containers
					.filter((element) => !used.has(attr(element, "id")))
					.map((element) => ({
						status: "warn",
						message: "Nothing starts a map in this container.",
						evidence: [describe(element)],
					}));
			}
			if (bootScripts.length > 0 || containers.length > 0) {
				return [
					{
						status: "warn",
						message:
							"There is no data block and no inline script, so nothing says which map to start. Ignore this if your own bundle starts the map.",
						evidence: [...bootScripts, ...containers].map(describe),
					},
				];
			}
			return [
				{
					status: "incomplete",
					message:
						"No Mapsight embed found. The page may start the map from its own bundle or show it in an iframe.",
				},
			];
		},
	},
	{
		id: "embed/data-block",
		expects: "boot.js can read every data block",
		fix: 'Print the block as <script type="application/json" data-mapsight-embed> with JSON that has containerId, preset and config. Do not escape it as HTML. In PHP, use json_encode with JSON_HEX_TAG.',
		source: markup,
		check: ({embed}) =>
			embed.blocks.length > 0
				? embed.blocks.flatMap(blockProblems)
				: undefined,
	},
	{
		id: "embed/container",
		expects: "Every map has a container of its own",
		fix: "Give each map one empty element with an id that occurs once on the page, and use this id as containerId.",
		source: markup,
		check: ({page, embed}) => {
			const uses = [
				...embed.blocks.flatMap(({element, data}) =>
					isObject(data) && typeof data.containerId === "string"
						? {id: data.containerId, element}
						: [],
				),
				...embed.inlineScripts.flatMap(({element, containerIds}) =>
					[...new Set(containerIds)].map((id) => ({id, element})),
				),
			];
			if (uses.length === 0) {
				return undefined;
			}
			return [...Map.groupBy(uses, ({id}) => id)].flatMap(
				([id, users]): Problem[] => {
					const found = page.byId.get(id) ?? [];
					const messages = [
						...(found.length === 0
							? ["The container of this map does not exist."]
							: []),
						...(found.length > 1
							? [
									`The id of the container occurs ${found.length} times.`,
								]
							: []),
						...(users.length > 1
							? [`${users.length} maps use the same container.`]
							: []),
					];
					const evidence = [
						`id: ${quote(id)}`,
						...users.map(({element}) => describe(element)),
						...(found.length > 1 ? found.map(describe) : []),
					];
					return messages.map((message) => ({
						status: "fail",
						message,
						evidence,
					}));
				},
			);
		},
	},
	{
		id: "embed/boot-script",
		expects: "boot.js is loaded as a module",
		fix: 'Add <script type="module" src="…/assets/boot.js"></script> once per page, without async. If your build has no boot.js, add it or use the inline script.',
		source: markup,
		check: ({page, embed}) => {
			const waiting = embed.blocks.filter(({started}) => !started);
			if (embed.bootScripts.length === 0 && waiting.length > 0) {
				const mayBeElsewhere =
					!page.isDocument ||
					page.elements.some(
						(element) =>
							element.tagName === "script" &&
							attr(element, "src"),
					);
				return [
					{
						status: mayBeElsewhere ? "warn" : "fail",
						message: mayBeElsewhere
							? "No boot.js found. Ignore this if another script starts the data blocks."
							: "The page has a data block, but no script that starts it.",
						evidence: waiting.map(({element}) => describe(element)),
					},
				];
			}
			// Without a data block, this can be the boot.js of something else.
			if (embed.bootScripts.length === 0 || embed.blocks.length === 0) {
				return undefined;
			}
			return embed.bootScripts.flatMap((element): Problem[] => {
				const evidence = [describe(element)];
				return [
					...(attr(element, "type")?.trim().toLowerCase() === "module"
						? []
						: [
								{
									status: "fail" as const,
									message:
										'boot.js has no type="module", so the browser stops at its first import.',
									evidence,
								},
							]),
					...(attr(element, "async") === undefined
						? []
						: [
								{
									status: "warn" as const,
									message:
										"With async, boot.js can run before the browser has read all data blocks.",
									evidence,
								},
							]),
				];
			});
		},
	},
	{
		id: "embed/stylesheet",
		expects: "The page links the stylesheet of the map",
		fix: 'Add <link rel="stylesheet" href="…/assets/mapsight.css">. Scripts do not add it.',
		source: markup,
		check: ({embed}) =>
			embed.blocks.length > 0 || embed.inlineScripts.length > 0
				? embed.stylesheets.length > 0
					? []
					: [
							{
								status: "warn",
								message:
									"No mapsight.css found. Ignore this if your own stylesheet contains it.",
							},
						]
				: undefined,
	},
	{
		id: "embed/files",
		expects: "Scripts and stylesheets of the map load",
		fix: "Open the address in a browser and correct path, deployment or server settings. GSB 11: pass 'integrity' => '' for these files, because gsb_csp adds a wrong hash.",
		source: docs("typo3-gsb.md"),
		check: (context) => {
			const {files} = context;
			const uses = files && mapFiles(context);
			return uses && uses.length > 0
				? uses.flatMap((use) => {
						const file = files.get(use.address.href);
						return file ? fileProblems(context, use, file) : [];
					})
				: undefined;
		},
	},
	{
		id: "embed/caching",
		expects: "Browsers ask for a new version of files with a fixed name",
		fix: "Send Cache-Control: no-cache for boot.js, embed.js, the presets and mapsight.css. Only files with a hash in their name may be kept for long.",
		source: markup,
		check: ({files}) => {
			const withFixedName = [...(files ?? [])].filter(
				(entry): entry is [string, Loaded] =>
					!(entry[1] instanceof LoadError) &&
					// A version in the address does the same job as a hash.
					!new URL(entry[0]).search &&
					!/[.-][\w-]{8,}\.(?:js|css)$/.test(fileName(entry[0])),
			);
			return withFixedName.length > 0
				? withFixedName.flatMap(([address, {headers}]): Problem[] => {
						const value = headers["cache-control"] ?? "";
						const age = Number(
							/\bmax-age=(\d+)/i.exec(value)?.[1] ?? 0,
						);
						const keptForLong =
							!/\bno-(?:cache|store)\b/i.test(value) &&
							(age > 3600 || /\bimmutable\b/i.test(value));
						return keptForLong
							? [
									{
										status: "warn",
										message:
											"Browsers may keep this file for a long time and then miss updates.",
										evidence: [
											quote(address),
											`Cache-Control: ${quote(value)}`,
										],
									},
								]
							: [];
					})
				: undefined;
		},
	},
];

interface MapFile {
	address: URL;
	type: "script" | "stylesheet";
	element: Element;
	integrity?: string | undefined;
}

/** More than any real page needs. A hostile page must not make this tool flood a server. */
const MAX_FILES = 50;

/** The files that the page itself names. */
export function mapFiles({
	embed,
	resolve,
}: Pick<Context, "embed" | "resolve">): MapFile[] {
	return [
		...embed.bootScripts.map((element) => ({
			address: attr(element, "src"),
			type: "script" as const,
			element,
			integrity: attr(element, "integrity"),
		})),
		...embed.stylesheets.map((element) => ({
			address: attr(element, "href"),
			type: "stylesheet" as const,
			element,
			integrity: attr(element, "integrity"),
		})),
		...embed.inlineScripts.flatMap(({element, text}) =>
			importedAddresses(text).map((address) => ({
				address,
				type: "script" as const,
				element,
			})),
		),
	]
		.slice(0, MAX_FILES)
		.flatMap((file) => {
			const address = file.address && resolve(file.address);
			return address ? {...file, address} : [];
		});
}

function blockProblems({
	element,
	marked,
	started,
	data,
	error,
}: DataBlock): Problem[] {
	const problem = (message: string, ...evidence: string[]): Problem => ({
		status: "fail",
		message,
		evidence: [describe(element), ...evidence],
	});
	if (started) {
		return [];
	}
	if (!isJsonScript(element)) {
		return [
			problem(
				'boot.js only reads <script> elements with type="application/json".',
			),
		];
	}
	if (error !== undefined) {
		const text = ownText(element);
		const reason = /&(?:quot|amp|#0*3[49]|#x2[27]);/i.test(text)
			? " It is escaped as HTML, but browsers do not decode text in scripts."
			: /[“”„‟«»]/.test(text)
				? " An editor has replaced the quotes with typographic ones."
				: "";
		return [
			problem(`The data block is not valid JSON.${reason}`, quote(error)),
		];
	}
	if (!isObject(data)) {
		return [problem("The data block is not a JSON object.")];
	}
	const {containerId, preset, config} = data;
	return [
		...(marked
			? []
			: [
					problem(
						"The block has no data-mapsight-embed attribute, so boot.js skips it.",
					),
				]),
		...(typeof containerId === "string" && containerId
			? []
			: [problem("The data block has no containerId.")]),
		...(typeof preset === "string" && preset
			? []
			: [problem("The data block has no preset.")]),
		// PHP prints an empty config as [], which works.
		...(config === undefined ||
		isObject(config) ||
		(Array.isArray(config) && config.length === 0)
			? []
			: [problem("The config in the data block is not an object.")]),
	];
}

function fileProblems(
	{address: page}: Context,
	{address, type, element, integrity}: MapFile,
	file: Loaded | LoadError,
): Problem[] {
	if (file instanceof LoadError) {
		return [
			{
				status: "incomplete",
				message:
					"This file could not be loaded from here. Check whether visitors can load it.",
				evidence: [describe(element), quote(file.message)],
			},
		];
	}
	const {url, status, headers, body} = file;
	const problem = (message: string, ...evidence: string[]): Problem => ({
		status: "fail",
		message,
		evidence: [describe(element), quote(url.href), ...evidence],
	});
	if (status !== 200) {
		return [
			problem(
				`The server answers with status ${status} for this file of the map.`,
			),
		];
	}
	const contentType = headers["content-type"] ?? "";
	const expected =
		type === "script"
			? /^\s*(?:text|application)\/(?:x-)?(?:java|ecma)script\s*(?:;|$)/i
			: /^\s*text\/css\s*(?:;|$)/i;
	const hashes = integrityHashes(integrity);
	const allowedOrigin = headers["access-control-allow-origin"];
	return [
		...(expected.test(contentType)
			? []
			: [
					problem(
						"The server sends this file with the wrong type, so the browser does not use it.",
						`Content-Type: ${quote(contentType) || "missing"}`,
					),
				]),
		...(page.protocol === "https:" &&
		[address, url].some(({protocol}) => protocol === "http:")
			? [
					problem(
						"The page uses https, but this file uses http. Browsers block that.",
					),
				]
			: []),
		...(type === "script" &&
		url.origin !== page.origin &&
		allowedOrigin !== "*" &&
		allowedOrigin !== page.origin
			? [
					problem(
						"This script is on another server, which does not allow it. Modules need the header Access-Control-Allow-Origin there.",
					),
				]
			: []),
		...(hashes.length > 0 && !matchesIntegrity(hashes, body)
			? [
					problem(
						"The integrity attribute does not match the file, so the browser blocks it.",
					),
				]
			: []),
	];
}

/** Browsers only look at the strongest algorithm in the attribute. */
function matchesIntegrity(hashes: string[], body: Buffer): boolean {
	const strongest = hashes
		.map((hash) => hash.split("-")[0]!)
		.sort()
		.at(-1)!;
	const actual = createHash(strongest).update(body).digest("base64");
	return hashes.includes(`${strongest}-${actual}`);
}
