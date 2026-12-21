import {type TokenStream, languages, tokenize} from "prismjs";

import "prismjs/components/prism-typescript.js";
import "prismjs/components/prism-jsx.js";
import "prismjs/components/prism-tsx.js";
import "prismjs/components/prism-json.js";
import "prismjs/components/prism-scss.js";
import "prismjs/components/prism-yaml.js";

const grammars: Record<string, string> = {
	ts: "typescript",
	html: "markup",
	js: "javascript",
};
type Role = "action" | "selector" | "component" | "hook" | "plugin" | "API";
export type CodeToken = {text: string; syntax?: string; role?: Role};

function roleFor(path: string, name: string): Role {
	if (path.endsWith("/actions")) return "action";
	if (path.endsWith("/selectors") || name.endsWith("Selector"))
		return "selector";
	if (
		path.includes("/components/") ||
		(/^[A-Z][a-z]/.test(name) && path.endsWith("-ui"))
	)
		return "component";
	if (path.includes("/hooks/") || /^use[A-Z]/.test(name)) return "hook";
	if (path.includes("/plugins/") || name.endsWith("Plugin")) return "plugin";
	return "API";
}

// Read local binding names, including default, namespace and aliased imports.
// Only symbols from Mapsight and the example's own list of APIs get emphasis.
function bindings(content: string, apis: string[]) {
	const names = new Map<string, Role>(apis.map((name) => [name, "API"]));
	for (const match of content.matchAll(
		/^import\s+(?!type\s)([^;"']+)\s+from\s+["']@mapsight\/([^"']+)["']/gm,
	)) {
		for (const item of match[1]!.replace(/[{}]/g, "").split(",")) {
			const spec = item.trim();
			if (!spec || spec.startsWith("type ")) continue;
			const name = spec.split(/\s+as\s+/).at(-1)!;
			names.set(name, roleFor(match[2]!, name));
		}
	}
	// Classify callbacks destructured from the UI hooks as actions as well.
	for (const match of content.matchAll(
		/const\s*\{([^{}]+)\}\s*=\s*(useMapActions|useFeatureSelection|useFeatureSourceActions)\b/g,
	)) {
		if (names.get(match[2]!) !== "hook") continue;
		for (const item of match[1]!.split(",")) {
			const [name, alias] = item.trim().split(/\s*:\s*/);
			if (name && name !== "selectedId")
				names.set(alias ?? name, "action");
		}
	}
	return names;
}

function syntaxTokens(path: string, content: string) {
	const extension = path.split(".").at(-1)!;
	const grammar = languages[grammars[extension] ?? extension];
	const tokens: CodeToken[] = [];
	function visit(token: TokenStream, syntax?: string) {
		if (typeof token === "string") tokens.push({text: token, syntax});
		else if (Array.isArray(token)) {
			for (const child of token) visit(child, syntax);
		} else visit(token.content, token.type);
	}
	visit(grammar ? tokenize(content, grammar) : content);
	return tokens;
}

/** Keep a dotted component or Sass expression together even when Prism splits it. */
export function sourceTokens(path: string, content: string, apis: string[]) {
	const syntax = syntaxTokens(path, content);
	if (!/\.(tsx?|jsx?|s?css)$/.test(path)) return syntax;
	const names = bindings(content, apis);
	if (!names.size) return syntax;
	const alternatives = [...names.keys()]
		.sort((a, b) => b.length - a.length)
		.map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
	const symbols = new RegExp(
		`(?<![\\w$])(?:${alternatives.join("|")})(?![\\w$])`,
		"g",
	);
	// Jump to usages rather than their import declarations.
	symbols.lastIndex =
		content.match(/^(?:import [^;]+;\s*)+/)?.[0].length ?? 0;
	let match = symbols.exec(content);
	const result: CodeToken[] = [];
	let start = 0;
	let cursor = 0;
	for (const token of syntax) {
		const end = start + token.text.length;
		while (match && match.index < end) {
			const text = match[0];
			const at = match.index;
			match = symbols.exec(content);
			if (token.syntax === "comment") continue;
			// Named style properties and identifiers can occur in strings.
			// Imported functions like map must not highlight unrelated .map() calls.
			if (
				!apis.includes(text) &&
				(token.syntax === "string" ||
					token.syntax === "attr-value" ||
					(content[at - 1] === "." && !content.endsWith("...", at)))
			)
				continue;
			if (cursor < at)
				result.push({
					text: content.slice(cursor, at),
					syntax: token.syntax,
				});
			const role = names.get(text.split(".")[0]!) ?? names.get(text);
			result.push({text, role});
			cursor = at + text.length;
		}
		if (cursor < end) {
			result.push({
				text: content.slice(cursor, end),
				syntax: token.syntax,
			});
			cursor = end;
		}
		start = end;
	}
	return result;
}
