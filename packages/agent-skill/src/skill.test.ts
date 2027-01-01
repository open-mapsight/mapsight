import {existsSync} from "node:fs";
import {readFile, readdir} from "node:fs/promises";

import {expect, it} from "vitest";

import {RULES} from "./rules/index.ts";
import {verify} from "./verify.ts";

const NAME = "mapsight-embed";
const SKILL = new URL(`../skills/${NAME}/`, import.meta.url);
const REPOSITORY = new URL("../../../", import.meta.url);

const read = (page: string) => readFile(new URL(page, SKILL), "utf8");

async function codeBlocks(page: string, language: string): Promise<string[]> {
	return [
		...(await read(page)).matchAll(
			new RegExp(`^\`\`\`${language}\\n(.*?)^\`\`\``, "gms"),
		),
	].map((match) => match[1]!);
}

// https://agentskills.io/specification
it("follows the Agent Skills format", async () => {
	const [, frontmatter = "", body = ""] =
		/^---\n(.*?)\n---\n(.*)$/s.exec(await read("SKILL.md")) ?? [];
	const fields = Object.fromEntries(
		frontmatter.split("\n").map((line) => {
			const [, key, value] = /^([a-z-]+): (.+)$/.exec(line)!;
			return [key!, value!];
		}),
	);
	expect(fields.name).toBe(NAME);
	expect(fields.description!.length).toBeLessThanOrEqual(1024);
	expect(fields.compatibility!.length).toBeLessThanOrEqual(500);
	// Unquoted YAML ends at ": " and " #".
	expect(Object.values(fields).join("\n")).not.toMatch(/: | #/);
	expect(body.split("\n").length).toBeLessThan(500);
});

it("tells the agent when to read each reference", async () => {
	const skill = await read("SKILL.md");
	const pages = await readdir(new URL("references/", SKILL));
	expect(pages.length).toBeGreaterThan(0);
	for (const page of pages) {
		expect(skill).toContain(`](references/${page}) `);
	}
});

it("has a page for every rule that links to this repository", () => {
	const prefix = "https://github.com/open-mapsight/mapsight/blob/main/";
	const pages = RULES.map(({source}) => source).filter((source) =>
		source.startsWith(prefix),
	);
	expect(pages.length).toBeGreaterThan(0);
	for (const page of pages) {
		const path = page.slice(prefix.length);
		expect([path, existsSync(new URL(path, REPOSITORY))]).toEqual([
			path,
			true,
		]);
	}
});

it("shows markup that passes the check with the policy it recommends", async () => {
	const [bootScript, inlineScript] = await codeBlocks(
		"references/embed-markup.md",
		"html",
	);
	const [header] = await codeBlocks(
		"references/content-security-policy.md",
		"http",
	);
	const policy = header!.trim().replace("Content-Security-Policy: ", "");
	for (const [html, csp] of [
		[bootScript!, policy],
		[
			inlineScript!.replace("…", "abc"),
			`${policy}; script-src 'self' 'nonce-abc'`,
		],
	] as const) {
		const {findings} = await verify(
			{html, csp: [csp], baseUrl: "https://www.example.com/"},
			{files: false},
		);
		expect(
			findings.filter(
				({status}) => status === "fail" || status === "warn",
			),
		).toEqual([]);
		expect(findings.map(({rule}) => rule)).toContain("csp/policy");
	}
});
