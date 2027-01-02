#!/usr/bin/env node
import {readFile} from "node:fs/promises";
import {text} from "node:stream/consumers";
import {parseArgs} from "node:util";

import {version} from "./load.ts";
import {toText} from "./report.ts";
import {verify} from "./verify.ts";

const HELP = `mapsight-verify checks pages with Mapsight maps: embed markup, files,
Content Security Policy and basic accessibility.

Usage:
  mapsight-verify <address | file | -> [options]
  mapsight-verify mcp [--allow-private]

  <address>          Page that is online
  <file>             HTML from a file, or - for standard input
  mcp                Serve the same check to agents over stdio

Options:
  --csp <policy>     Check this policy instead of the one the server sends.
                     Repeat it for several policies
  --base-url <url>   With a file: address the page has or will have
  --no-files         Do not load boot.js, modules and stylesheets
  --allow-private    Also load addresses of this computer and its network
  --json             Print the report as JSON
  --version
  --help

Exit status: 0 without FAIL, 1 with FAIL, 2 if the check was not possible
`;

async function main(args: string[]): Promise<number> {
	const {values, positionals} = parseArgs({
		args,
		allowPositionals: true,
		options: {
			"allow-private": {type: "boolean", default: false},
			"base-url": {type: "string"},
			csp: {type: "string", multiple: true},
			help: {type: "boolean", short: "h"},
			json: {type: "boolean"},
			"no-files": {type: "boolean", default: false},
			version: {type: "boolean"},
		},
	});
	if (values.version) {
		process.stdout.write(`${version}\n`);
		return 0;
	}
	if (values.help) {
		process.stdout.write(HELP);
		return 0;
	}
	const [target, ...rest] = positionals;
	if (target === undefined || rest.length > 0) {
		process.stderr.write(HELP);
		return 2;
	}

	const allowPrivate = values["allow-private"];
	if (target === "mcp") {
		// Only now, because the command line check does not need the MCP library.
		const {serveMcp} = await import("./mcp.ts");
		await serveMcp({allowPrivate});
		return 0;
	}

	const {csp} = values;
	const report = await verify(
		/^https?:\/\//i.test(target)
			? {url: target, csp}
			: {
					html:
						target === "-"
							? await text(process.stdin)
							: await readFile(target, "utf8"),
					baseUrl: values["base-url"],
					csp,
				},
		{allowPrivate, files: !values["no-files"]},
	);
	process.stdout.write(
		`${values.json ? JSON.stringify(report, null, "\t") : toText(report)}\n`,
	);
	return report.summary.fail > 0 ? 1 : 0;
}

try {
	process.exitCode = await main(process.argv.slice(2));
} catch (error) {
	process.stderr.write(
		`${error instanceof Error ? error.message : String(error)}\n`,
	);
	process.exitCode = 2;
}
