import {readFileSync} from "node:fs";
import {resolve} from "node:path";

import createHelperImportsFromProgram from "./helpers/createHelperImportsFromProgram.ts";
import createModulesMapFromDependencies from "./helpers/createModulesMapFromDependencies.ts";
import findLocalHelpersInProgram, {
	LOCAL_HELPER_NAMES,
} from "./helpers/findLocalHelpersInProgram.ts";

export type TemplateArgs<
	TAdditionalData extends Record<string, unknown> = Record<string, unknown>,
> = TAdditionalData & {
	__meta: {
		styleNames: string[];
		stateNames: string[];
		groupNames: string[];
		declarationNames: string[];
		styleProps: string[];
		stylePropExpressions: string[];
		/**
		 * Serialized `StyleProvenance` object literal (diagnostics mode only).
		 * The default template exports it as `mapsightStyleDiagnostics`.
		 */
		diagnostics?: string;
		/**
		 * `program2` without the comments of diagnostics mode. Look for helper
		 * calls in this one, because a comment can contain any text.
		 */
		uncommentedProgram2?: string;
	};
	program1: string;
	program2: string;
	program0?: string;
};
export type Template<
	TAdditionalData extends Record<string, unknown> = Record<string, unknown>,
> = (args: TemplateArgs<TAdditionalData>) => string;

const templateSource = readFileSync(
	resolve(import.meta.dirname, "template.source.js"),
	"utf8",
);

const replaceTag = (content: string, tag: string, value: string) => {
	const pattern = `\\/\\*\\s*${tag}-start:\\s*\\*\\/[\\s\\S]*?\\/\\*\\s*:${tag}-end\\s*\\*\\/`;
	return content.replace(new RegExp(pattern, "g"), () => value);
};

/** Keeps the content of a tagged region and drops its marker comments. */
const unwrapTag = (content: string, tag: string) => {
	const pattern = `\\/\\*\\s*${tag}-start:\\s*\\*\\/\\n?([\\s\\S]*?)\\/\\*\\s*:${tag}-end\\s*\\*\\/\\n?`;
	return content.replace(
		new RegExp(pattern, "g"),
		(_, inner: string) => inner,
	);
};

const withStateBinding = (program: string, uncommented = program) =>
	uncommented.includes("switch (state) {")
		? `const state = props["state"];${program}`
		: program;

/** Standalone declaration program for renderers that do their own symbolization. */
export const declarationTemplate: Template = ({
	__meta: {uncommentedProgram2},
	program2,
}) => {
	const helpers = findLocalHelpersInProgram(
		uncommentedProgram2 ?? program2,
	).map((name) => {
		const start = "/* helper-" + name + "-start: */";
		const end = "/* :helper-" + name + "-end */";
		const index = templateSource.indexOf(start);
		const limit = templateSource.indexOf(end);
		if (index < 0 || limit <= index)
			throw new Error("Missing helper " + name);
		return templateSource.slice(index + start.length, limit).trim();
	});
	return [
		// Untyped generated JS must not fail consumers that enable checkJs.
		"// @ts-nocheck",
		...helpers,
		"export default function declarations(env, props, geometryType, style = env.style) {",
		"  const {mapsightRuntimeIcon, mapsightRuntimeIconSize} = env;",
		"  const d = {};",
		"  " + withStateBinding(program2, uncommentedProgram2),
		"  return d;",
		"}",
		"",
	].join("\n");
};

const defaultTemplate = ({
	__meta,
	program1,
	program2,
	program0 = "",
}: TemplateArgs) => {
	const {
		declarationNames,
		styleProps,
		styleNames,
		diagnostics,
		uncommentedProgram2 = program2,
	} = __meta;
	const {map: constructorMap, imports: styleImports} =
		createModulesMapFromDependencies(declarationNames);
	const programs = `${program0}\n${program1}\n${uncommentedProgram2}`;
	const helperImports = createHelperImportsFromProgram(programs);
	const usedHelpers = findLocalHelpersInProgram(programs);
	const combinedImports = [styleImports, helperImports]
		.filter(Boolean)
		.join("\n");

	let result = "// @ts-nocheck\n" + templateSource;
	result = replaceTag(result, "imports", combinedImports);
	for (const name of LOCAL_HELPER_NAMES) {
		const tag = `helper-${name}`;
		result = usedHelpers.includes(name)
			? unwrapTag(result, tag)
			: replaceTag(result, tag, "");
	}
	result = replaceTag(result, "constructorMap", constructorMap);
	result = replaceTag(result, "styleNames", JSON.stringify(styleNames));
	result = replaceTag(result, "styleProps", JSON.stringify(styleProps));
	result = replaceTag(result, "program0", withStateBinding(program0));
	result = replaceTag(result, "program1", withStateBinding(program1));
	result = replaceTag(
		result,
		"program2",
		withStateBinding(program2, uncommentedProgram2),
	);

	// Strip source map comments injected by tsc or other tooling.
	result = result.replace(/\/\/# sourceMappingURL=[^\n]*/g, "");
	result = result.replace(/\/\*# sourceMappingURL=[^*]*\*\//g, "");

	if (diagnostics) {
		result += `\n/** Compiler provenance for style debugging (compiled with diagnostics). */\nexport const mapsightStyleDiagnostics = ${diagnostics};\n`;
	}

	return result;
};

export default defaultTemplate;
