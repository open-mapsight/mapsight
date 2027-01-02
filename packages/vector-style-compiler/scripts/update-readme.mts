import {readFile, writeFile} from "node:fs/promises";
import {resolve} from "node:path";

function escapeRegExp(value: string): string {
	// $& means the whole matched string
	return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

type CustomCssProperty = {
	name: string;
	description: string;
	deprecated: boolean | string;
	sinceVersion: string;
};

function replaceTagContents(contents: string, tagName: string, to: string) {
	const tagNameEscaped = escapeRegExp(tagName);
	const pattern = new RegExp(
		`<!--\\s*?${tagNameEscaped}:\\s*?-->[\\w\\W]*?<!--\\s*?:${tagNameEscaped}\\s*?-->`,
		"gi",
	);

	return contents.replace(
		pattern,
		() => `<!-- ${tagName}: -->

${to}<!-- :${tagName} -->`,
	);
}

const docsTemplate = (a: CustomCssProperty) =>
	`#### ${a.name}

${`Description: ${a.description}`.trim()}

Since version: ${a.sinceVersion}

${
	a.deprecated
		? "NOTE: Deprecated" +
			(typeof a.deprecated === "string" ? ": " + a.deprecated : "!") +
			"\n\n"
		: ""
}`;

async function main(): Promise<void> {
	// TODO: move "src/data/custom-css-properties.json" out of the src dir.
	// 1. it's not used for/in the pkg output (aka dist)
	// 2. the only code reading that file is this one and it's not part of the src dir
	const filePath = resolve(
		import.meta.dirname,
		"../src/data/custom-css-properties.json",
	);

	const data = await readFile(filePath, "utf8");

	const customCssProperties = JSON.parse(data) as Array<CustomCssProperty>;
	const customCssPropertiesList = customCssProperties
		.map((a) => a.name)
		.join(",");
	const customCssPropertiesDocs = customCssProperties
		.map(docsTemplate)
		.join("");

	const readmePath = resolve(import.meta.dirname, "../README.md");
	const original = await readFile(readmePath, "utf8");
	const withList = replaceTagContents(
		original,
		"CUSTOM_CSS_PROPERTIES_LIST",
		customCssPropertiesList,
	);
	const updated = replaceTagContents(
		withList,
		"CUSTOM_CSS_PROPERTIES_DOCS",
		customCssPropertiesDocs,
	);

	if (updated === original) {
		console.log("No changes!");
		return;
	}

	await writeFile(readmePath, updated);
	console.log("Modified files: README.md");
}

await main();
