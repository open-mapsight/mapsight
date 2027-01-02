import {
	type DefaultTreeAdapterTypes as Tree,
	defaultTreeAdapter,
	parse,
} from "parse5";

export type Element = Tree.Element;

export interface Page {
	/** All elements in document order. Contents of `<template>` are left out, as in the browser. */
	elements: Element[];
	/** Where each element is in `elements`. */
	position: Map<Element, number>;
	byId: Map<string, Element[]>;
	/** `<label>` elements by the id they belong to. */
	labels: Map<string, Element[]>;
	/** False for a snippet without `<html>`, `<head>`, `<title>` or `<body>`. */
	isDocument: boolean;
}

/** Browsers stop at this depth, too. Without a limit, a hostile page could keep the parser busy for hours. */
const MAX_DEPTH = 512;

export class NestingError extends Error {}

export function parsePage(html: string): Page {
	let depth = 0;
	const document = parse(html, {
		sourceCodeLocationInfo: true,
		treeAdapter: {
			...defaultTreeAdapter,
			onItemPush: () => {
				if (++depth > MAX_DEPTH) {
					throw new NestingError(
						`The HTML has more than ${MAX_DEPTH} elements inside each other`,
					);
				}
			},
			onItemPop: () => {
				depth--;
			},
		},
	});
	const elements = descendants(document);
	return {
		elements,
		position: new Map(elements.map((element, index) => [element, index])),
		byId: Map.groupBy(elements, (element) => attr(element, "id") ?? ""),
		labels: Map.groupBy(
			elements.filter(({tagName}) => tagName === "label"),
			(element) => attr(element, "for") ?? "",
		),
		isDocument:
			document.childNodes.some(
				({nodeName}) => nodeName === "#documentType",
			) ||
			// The parser adds missing tags, but those have no location.
			elements.some(
				({tagName, sourceCodeLocation}) =>
					sourceCodeLocation &&
					["html", "head", "title", "body"].includes(tagName),
			),
	};
}

/** Elements below a node in document order. Without recursion, so deep nesting cannot overflow the stack. */
export function descendants(root: Tree.ParentNode): Element[] {
	const found: Element[] = [];
	const waiting = root.childNodes.toReversed();
	for (let node = waiting.pop(); node; node = waiting.pop()) {
		if ("tagName" in node) {
			found.push(node);
			for (const child of node.childNodes.toReversed()) {
				waiting.push(child);
			}
		}
	}
	return found;
}

/** The element itself and everything around it, from the inside out. */
export function selfAndAncestors(element: Element): Element[] {
	const found: Element[] = [];
	for (
		let node: Tree.ParentNode | null = element;
		node;
		node = "parentNode" in node ? node.parentNode : null
	) {
		if ("tagName" in node) {
			found.push(node);
		}
	}
	return found;
}

export function attr(element: Element, name: string): string | undefined {
	return element.attrs.find((attribute) => attribute.name === name)?.value;
}

export function hasClass(element: Element, name: string): boolean {
	return (attr(element, "class") ?? "").split(/\s+/).includes(name);
}

/** Text directly inside the element. Enough for `<script>`, `<style>` and `<title>`. */
export function ownText(element: Element): string {
	return element.childNodes
		.map((node) => ("value" in node ? node.value : ""))
		.join("");
}

/** Makes page content safe to show: one line, no control or invisible characters, not too long. */
export function quote(text: string, length = 160): string {
	const line = text.replace(/[\s\p{Cc}\p{Cf}]+/gu, " ").trim();
	return line.length > length ? `${line.slice(0, length - 1)}…` : line;
}

/** The start tag with its line, as evidence in a report. */
export function describe(element: Element): string {
	const attributes = element.attrs.map(({name, value}) =>
		value ? ` ${name}="${quote(value, 80)}"` : ` ${name}`,
	);
	const line = element.sourceCodeLocation?.startLine;
	return `${quote(`<${element.tagName}${attributes.join("")}>`, 200)}${line ? ` (line ${line})` : ""}`;
}
