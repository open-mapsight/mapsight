import postcss, {type Declaration, type Rule} from "postcss";

import mapValue from "./cssToRules/mapValue.ts";
import {
	STYLE_KINDS,
	STYLE_PROPERTIES,
	findMeantProperty,
} from "./helpers/styleProperties.ts";
import tokenizeSelector, {
	splitAttributeSelectorContent,
} from "./helpers/tokenizeSelector.ts";

/** At-rules that Sass and other tools add, and that never held styles. */
const HARMLESS_AT_RULES = ["charset", "font-face", "namespace"];

/**
 * CSS properties without an effect that style sheets of Mapsight have always
 * contained. A warning about them would not help anyone.
 */
const HARMLESS_PROPERTIES = ["cursor"];

const QUOTED_STRING = /"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/gs;

const CHANNEL_SPACES = new Map([
	["red", "rgb"],
	["green", "rgb"],
	["blue", "rgb"],
	["hue", "hsl"],
	["saturation", "hsl"],
	["lightness", "hsl"],
	["whiteness", "hwb"],
	["blackness", "hwb"],
]);

const COLOR_ADJUSTMENTS = new Set([
	"adjust-hue",
	"darken",
	"desaturate",
	"fade-in",
	"fade-out",
	"lighten",
	"opacify",
	"saturate",
	"transparentize",
]);

function checkSassColorFunction(
	value: string,
	text: string,
): string | undefined {
	const unquoted = value.replace(QUOTED_STRING, " ");
	for (const [, name = ""] of unquoted.matchAll(
		/(?:^|[\s,(])([a-z-]+)(?=\()/g,
	)) {
		const space = CHANNEL_SPACES.get(name);
		let replacement: string;
		if (space) {
			replacement = `color.channel($color, "${name}", $space: ${space})`;
		} else if (name === "alpha" || name === "opacity") {
			replacement = 'color.channel($color, "alpha")';
		} else if (COLOR_ADJUSTMENTS.has(name)) {
			replacement = "color.adjust() or color.scale()";
		} else if (name === "ie-hex-str") {
			return `"${text}" contains an unevaluated ie-hex-str() call. Use color.ie-hex-str() from "sass:color" in the Sass source.`;
		} else {
			continue;
		}
		return `Sass 2 has no ${name}() function for "${text}". Use ${replacement} from "sass:color".`;
	}
}

/** A value that is only a division, unlike the "/" in a font such as 13px/1.5 Arial. */
const DIVISION = /^-?[\d.]+[a-z%]*\s*\/\s*-?[\d.]+[a-z%]*$/i;

const isPropertyName = (selector: string) => /^[A-Za-z_][\w-]*$/.test(selector);

function isValidExpression(expression: string): boolean {
	try {
		// Only parses the code; the function is never called.
		// eslint-disable-next-line @typescript-eslint/no-implied-eval
		new Function(`return (${expression}\n);`);
		return true;
	} catch (error) {
		// A browser may disable dynamic code generation. Only a syntax
		// error tells us that the expression itself is invalid.
		return !(error instanceof SyntaxError);
	}
}

function checkAttribute(attribute: string): string[] {
	const content = attribute.slice(1, -1).trim();
	const [name, value] = splitAttributeSelectorContent(content);

	if (name.startsWith("|js")) {
		const expression = value?.replace(/^(['"])(.*)\1$/s, "$2") ?? "";
		return isValidExpression(expression)
			? []
			: [`${attribute} does not contain a valid JavaScript expression.`];
	}
	if (/^["']/.test(name) || /^(env-|props?\|)?prop\|/.test(name)) {
		return [];
	}
	if (/[$^*~|<>!]$/.test(name) || /[<>]/.test(name)) {
		return [
			`${attribute} never matches, because "=" is the only operator. Use [|js="…"] for other comparisons.`,
		];
	}
	if (value !== undefined && /^(["']).*\1\s*[a-z]$/i.test(value)) {
		return [`${attribute} never matches, because flags are not supported.`];
	}
	return [];
}

function checkNegation(token: string): string[] {
	const parts = tokenizeSelector(token.slice(5, -1));
	return parts.length === 1
		? parts.flatMap(checkAttribute)
		: [`${token} can only contain a single attribute, such as [a=1].`];
}

function checkToken(token: string): string[] {
	if (token.startsWith("[")) {
		return checkAttribute(token);
	}
	if (token.startsWith(":not(")) {
		return checkNegation(token);
	}
	if (!/^[#.:*]/.test(token)) {
		return [`"${token}" is ignored.`];
	}
	const nextPart = token.slice(1).search(/[#.:*[>+~]/) + 1;
	return nextPart > 0 && !token.includes("\\")
		? [
				token.startsWith("*")
					? `Only "*" counts in ${token}. Put a space after it.`
					: `${token} is read as a single name. Put a space between its parts: ${token.slice(0, nextPart)} ${token.slice(nextPart)}`,
			]
		: [];
}

function checkSelector(selector: string): string[] {
	const tokens = tokenizeSelector(selector);
	const warnings = tokens.flatMap(checkToken);

	for (const [prefix, name] of [
		["#", "style"],
		[".", "group"],
		[":", "state"],
	] as const) {
		const parts = tokens.filter(
			(token) => token.startsWith(prefix) && !token.startsWith(":not("),
		);
		if (parts.length > 1) {
			warnings.push(
				`Only the first ${name} counts, so ${parts.slice(1).join(" ")} is ignored.`,
			);
		}
	}
	return warnings;
}

type StyleDeclaration = {property: string; declaration: Declaration};

/** Declarations of a rule, including those in blocks such as `fill { color: red }`. */
function collectDeclarations(rule: Rule, prefix = ""): StyleDeclaration[] {
	return rule.nodes.flatMap((node): StyleDeclaration[] => {
		if (node.type === "decl") {
			return [{property: prefix + node.prop, declaration: node}];
		}
		return node.type === "rule" && isPropertyName(node.selector)
			? collectDeclarations(node, `${prefix}${node.selector}-`)
			: [];
	});
}

function checkNestedRules(rule: Rule): string[] {
	return rule.nodes.flatMap((node) => {
		if (node.type === "atrule") {
			return [
				`@${node.name} is not supported, so its content is dropped.`,
			];
		}
		if (node.type !== "rule") {
			return [];
		}
		return isPropertyName(node.selector)
			? checkNestedRules(node)
			: [
					`The nested rule "${node.selector}" is dropped. Write it as a rule of its own.`,
				];
	});
}

function checkValue({property, declaration}: StyleDeclaration): string[] {
	const {value} = declaration;
	const text = `${property}: ${value}`;
	const warnings: string[] = [];

	if (declaration.important) {
		warnings.push(`!important has no effect in "${text}".`);
	}
	if (/\battr\(\s*(?:"[^"]*"|'[^']*'|[^()"',]*),/.test(value)) {
		warnings.push(
			`attr() has no fallback value, so "${text}" reads a property with a comma in its name.`,
		);
	}
	if (/\bvar\(/.test(value)) {
		warnings.push(
			`var() is not supported in "${text}". Use a Sass variable.`,
		);
	}
	const colorWarning = checkSassColorFunction(value, text);
	if (colorWarning) {
		warnings.push(colorWarning);
	}
	if (DIVISION.test(value)) {
		warnings.push(
			`"/" does not divide in "${text}". Use math.div() from "sass:math".`,
		);
	}
	if (
		STYLE_KINDS.includes(property) &&
		!/^["']?(none|unset)["']?$/.test(value) &&
		!value.includes("(")
	) {
		warnings.push(
			`"${text}" is not supported and removes the ${property}. The value can only be none or unset.${["circle", "icon", "regularShape"].includes(value) ? ` Did you mean "image-type: ${value}"?` : ""}`,
		);
	}
	if (!isValidExpression(String(mapValue(value).value))) {
		warnings.push(
			`"${text}" does not compile to valid JavaScript, so the generated module cannot be loaded. calc() takes a JavaScript expression without CSS units.`,
		);
	}
	return warnings;
}

function checkDeclarations(
	declarations: StyleDeclaration[],
	reportedProperties: Set<string>,
): string[] {
	const properties = new Set(declarations.map(({property}) => property));

	return declarations.flatMap((entry) => {
		const {property} = entry;
		if (
			property.startsWith("--") ||
			HARMLESS_PROPERTIES.includes(property)
		) {
			return [];
		}

		const warnings = checkValue(entry);
		if (!STYLE_PROPERTIES.has(property)) {
			if (!reportedProperties.has(property)) {
				reportedProperties.add(property);
				const meant = findMeantProperty(property);
				warnings.push(
					`The property "${property}" is unknown and has no effect.${meant ? ` Did you mean "${meant}"?` : ""}`,
				);
			}
			return warnings;
		}

		const parts = property.split("-");
		for (let length = 1; length < parts.length; length++) {
			const shorthand = parts.slice(0, length).join("-");
			if (properties.has(shorthand)) {
				warnings.push(
					`"${property}" has no effect, because the same rule sets "${shorthand}".`,
				);
			}
		}
		return warnings;
	});
}

/**
 * Finds parts of a style sheet that the compiler silently ignores or reads in
 * another way than CSS does. The result names the selector they belong to.
 */
export default function findSourceWarnings(content: string): string[] {
	const warnings: string[] = [];
	const reportedProperties = new Set<string>();

	for (const node of postcss.parse(content).nodes) {
		if (node.type === "atrule" && !HARMLESS_AT_RULES.includes(node.name)) {
			warnings.push(
				`@${node.name} is not supported, so its content is dropped.`,
			);
		}
		if (node.type === "rule") {
			warnings.push(
				...[
					...node.selectors.flatMap(checkSelector),
					...checkNestedRules(node),
					...checkDeclarations(
						collectDeclarations(node),
						reportedProperties,
					),
				].map((message) => `${node.selector}: ${message}`),
			);
		}
	}
	return [...new Set(warnings)];
}
