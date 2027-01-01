import {
	type Element,
	type Page,
	attr,
	hasClass,
	ownText,
	selfAndAncestors,
} from "./html.ts";

/** A JSON block that tells `boot.js` what to start. */
export interface DataBlock {
	element: Element;
	/** `boot.js` only reads blocks with the marker, and removes it once the map has started. */
	marked: boolean;
	/** The marker is gone and the container has content, so this is the page after the start. */
	started: boolean;
	/** The parsed text, or undefined if it is not valid JSON. */
	data?: unknown;
	error?: string;
}

/** A script in the page text that starts a map. */
export interface InlineScript {
	element: Element;
	text: string;
	containerIds: string[];
}

export interface Embed {
	blocks: DataBlock[];
	bootScripts: Element[];
	inlineScripts: InlineScript[];
	stylesheets: Element[];
	preloads: Element[];
	/** Elements named by a block or a script, or marked with the class from the snippets. */
	containers: Element[];
	/** Containers and the maps of other libraries, each only once. */
	mapAreas: Element[];
}

const MARKER = "data-mapsight-embed";

export function findEmbed(page: Page): Embed {
	const {elements} = page;
	const scripts = elements.filter(({tagName}) => tagName === "script");
	const blocks = elements.flatMap(
		(element) => readBlock(element, page) ?? [],
	);
	const inlineScripts = scripts
		.filter((element) => attr(element, "src") === undefined)
		.map((element) => ({element, text: ownText(element)}))
		.filter(({text}) => /\b(?:mountEmbed|browserEmbed)\s*\(/.test(text))
		.map((script) => ({
			...script,
			containerIds: [
				...script.text.matchAll(
					/\b(?:mountEmbed|getElementById)\s*\(\s*["'`]([^"'`\s]{1,200})["'`]/g,
				),
			].map((match) => match[1]!),
		}));

	const ids = new Set([
		...blocks.flatMap(({data}) =>
			isObject(data) && typeof data.containerId === "string"
				? data.containerId
				: [],
		),
		...inlineScripts.flatMap(({containerIds}) => containerIds),
	]);
	const containers = elements.filter(
		(element) =>
			ids.has(attr(element, "id") ?? "") ||
			hasClass(element, "mapsight-embed"),
	);
	const links = elements.filter(({tagName}) => tagName === "link");
	return {
		blocks,
		bootScripts: scripts.filter((element) =>
			/^boot\b[\w.-]*\.js$/.test(fileName(attr(element, "src"))),
		),
		inlineScripts,
		stylesheets: links.filter(
			(element) =>
				hasRelation(element, "stylesheet") &&
				/^mapsight\b[\w.-]*\.css$/.test(
					fileName(attr(element, "href")),
				),
		),
		preloads: links.filter((element) =>
			hasRelation(element, "modulepreload"),
		),
		containers,
		mapAreas: outermost([
			...containers,
			...elements.filter(
				(element) =>
					[
						"maplibregl-map",
						"mapboxgl-map",
						"leaflet-container",
					].some((name) => hasClass(element, name)) ||
					element.childNodes.some(
						(child) =>
							"tagName" in child &&
							hasClass(child, "ol-viewport"),
					),
			),
		]),
	};
}

/** Addresses that a module loads: `import … from "x"`, `import "x"`, `import("x")`, `export … from "x"`. */
export function importedAddresses(code: string): string[] {
	return [
		...code.matchAll(
			/(?:\bfrom\s*|\bimport\s*(?:\(\s*)?)["'`]((?:\.{0,2}\/|https?:)[^"'`\s]{1,2000})["'`]/g,
		),
	].map((match) => match[1]!);
}

/** Addresses that a stylesheet loads with `@import`. */
export function importedStylesheets(css: string): string[] {
	return [
		...css.matchAll(/@import\s*(?:url\(\s*)?["']?([^"')\s;]{1,2000})/gi),
	].map((match) => match[1]!);
}

export function isObject(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The last part of an address, without `?v=…`. */
export function fileName(address = ""): string {
	return address.trim().split(/[?#]/)[0]!.split("/").at(-1)!;
}

/** Whether `boot.js` would look at this element, apart from the marker. */
export function isJsonScript(element: Element): boolean {
	return (
		element.tagName === "script" &&
		attr(element, "type")?.toLowerCase() === "application/json"
	);
}

function readBlock(element: Element, page: Page): DataBlock | undefined {
	const marked = attr(element, MARKER) !== undefined;
	if (!marked && !isJsonScript(element)) {
		return undefined;
	}
	try {
		const data: unknown = JSON.parse(ownText(element));
		if (marked) {
			return {element, marked, started: false, data};
		}
		if (
			!isObject(data) ||
			typeof data.containerId !== "string" ||
			typeof data.preset !== "string"
		) {
			return undefined;
		}
		const container = page.byId.get(data.containerId)?.[0];
		return {
			element,
			marked,
			started: !!container?.childNodes.some((node) => "tagName" in node),
			data,
		};
	} catch (error) {
		return marked
			? {element, marked, started: false, error: (error as Error).message}
			: undefined;
	}
}

function hasRelation(element: Element, relation: string): boolean {
	return (attr(element, "rel") ?? "")
		.toLowerCase()
		.split(/\s+/)
		.includes(relation);
}

function outermost(elements: Element[]): Element[] {
	const all = new Set(elements);
	return [...all].filter(
		(element) =>
			!selfAndAncestors(element)
				.slice(1)
				.some((ancestor) => all.has(ancestor)),
	);
}
