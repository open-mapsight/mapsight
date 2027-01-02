import {fileURLToPath} from "node:url";

import {Client} from "@modelcontextprotocol/client";
import {SkillsClient} from "@modelcontextprotocol/client/ext/skills";
import {StdioClientTransport} from "@modelcontextprotocol/client/stdio";
import {afterAll, describe, expect, it} from "vitest";

import {serve} from "./test-fixtures/server.ts";

const CLI = fileURLToPath(new URL("cli.ts", import.meta.url));

/** Starts the server as a client does. */
async function connect(
	args: string[] = [],
	mode: "auto" | "legacy" = "auto",
): Promise<Client> {
	const client = new Client(
		{name: "test", version: "1.0.0"},
		{versionNegotiation: {mode}},
	);
	await client.connect(
		new StdioClientTransport({
			command: process.execPath,
			args: [CLI, "mcp", ...args],
		}),
	);
	return client;
}

const [client, legacyClient, openClient] = await Promise.all([
	connect(),
	connect([], "legacy"),
	connect(["--allow-private"]),
]);
afterAll(async () => {
	await Promise.all(
		[client, legacyClient, openClient].map((each) => each.close()),
	);
});

async function check(
	args: Record<string, unknown>,
	from = client,
): Promise<{text: string; isError: boolean}> {
	const {content, isError = false} = await from.callTool({
		name: "check_map_page",
		arguments: args,
	});
	const [block] = content;
	return {text: block?.type === "text" ? block.text : "", isError};
}

describe("MCP server", () => {
	it.each([
		["the current", client],
		["the earlier", legacyClient],
	])("offers the check to clients of %s protocol", async (_, from) => {
		const {tools} = await from.listTools();
		expect(tools.map(({name}) => name)).toEqual(["check_map_page"]);
		expect(tools[0]!.annotations).toMatchObject({readOnlyHint: true});
		const {text, isError} = await check({html: "<iframe></iframe>"}, from);
		expect(isError).toBe(false);
		expect(text).toContain("FAIL a11y/iframe-title");
	});

	it("passes all arguments on", async () => {
		const {text} = await check({
			html: '<script type="module">mountEmbed("map")</script>',
			baseUrl: "https://www.example.com/karte",
			csp: ["script-src 'self'"],
		});
		expect(text).toContain("HTML for https://www.example.com/karte");
		expect(text).toContain("FAIL csp/inline-script");
	});

	it("does not let the agent open the local network", async () => {
		const url = await serve({"/": "<!doctype html><title>Karte</title>"});
		const refused = await check({url});
		expect(refused.isError).toBe(true);
		expect(refused.text).toContain("--allow-private");
		const tricked = await check({url, allowPrivate: true});
		expect(tricked.isError).toBe(true);
		expect(tricked.text).not.toContain("a11y/page-language");
		const allowed = await check({url}, openClient);
		expect(allowed.isError).toBe(false);
		expect(allowed.text).toContain("FAIL a11y/page-language");
	});

	it.each([
		["nothing", {}],
		["empty text", {url: "", html: ""}],
		["both", {url: "https://www.example.com/", html: "<p>"}],
	])("asks for either an address or HTML if it gets %s", async (_, args) => {
		expect(await check(args)).toEqual({
			text: "Pass either url or html",
			isError: true,
		});
	});

	it("ignores options that an agent leaves empty", async () => {
		const {text, isError} = await check({
			url: "",
			html: "<p>",
			baseUrl: "",
			csp: [],
		});
		expect(isError).toBe(false);
		expect(text).toContain("Content Security Policy: unknown");
	});

	it("offers the skill with its references", async () => {
		const skills = new SkillsClient(client);
		expect(skills.supported).toBe(true);
		const {skills: found, invalid} = await skills.list();
		expect(invalid).toEqual([]);
		expect(found.map(({frontmatter}) => frontmatter.name)).toEqual([
			"mapsight-embed",
		]);
		const {skill} = await skills.get(found[0]!.uri);
		const {body} = await skills.read(skill);
		expect(body).toContain("# Mapsight maps in CMS pages");
		const {text} = await skills.read(skill, "references/embed-markup.md");
		expect(text).toContain("# Embed markup");
	});
});
