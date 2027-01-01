import {execFile} from "node:child_process";
import {readFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";

import {describe, expect, it} from "vitest";

import {serve} from "./test-fixtures/server.ts";
import type {Report} from "./verify.ts";

const CLI = fileURLToPath(new URL("cli.ts", import.meta.url));
const BOOT_PAGE = fileURLToPath(
	new URL("test-fixtures/boot.html", import.meta.url),
);
const {version} = JSON.parse(
	await readFile(new URL("../package.json", import.meta.url), "utf8"),
) as {version: string};

function run(
	args: string[],
	input?: string,
): Promise<{status: number; stdout: string; stderr: string}> {
	return new Promise((resolve) => {
		const child = execFile(
			process.execPath,
			[CLI, ...args],
			(_, stdout, stderr) => {
				resolve({status: child.exitCode!, stdout, stderr});
			},
		);
		child.stdin!.end(input);
	});
}

describe("mapsight-verify", () => {
	it("checks a file", async () => {
		const {status, stdout, stderr} = await run([BOOT_PAGE]);
		expect(stdout).toContain("embed/data-block");
		expect({status, stderr}).toEqual({status: 0, stderr: ""});
	});

	it("checks standard input", async () => {
		const {status, stdout} = await run(
			["-", "--csp", "script-src 'self'", "--csp", "img-src 'none'"],
			'<div id="map"></div><script>mountEmbed("map")</script>',
		);
		expect(stdout).toContain("FAIL csp/inline-script");
		expect(stdout).toContain("WARN csp/image-data");
		expect(status).toBe(1);
	});

	it("loads the files of the page, unless told otherwise", async () => {
		const html = await readFile(BOOT_PAGE, "utf8");
		const args = ["-", "--base-url", await serve({}), "--allow-private"];
		const [withFiles, without] = await Promise.all([
			run(args, html),
			run([...args, "--no-files"], html),
		]);
		expect(withFiles.stdout).toContain("FAIL embed/files");
		expect(withFiles.status).toBe(1);
		expect(without.stdout).not.toContain("embed/files");
		expect(without.status).toBe(0);
	});

	it("loads local pages only with --allow-private", async () => {
		const url = await serve({"/": "<!doctype html><title>Karte</title>"});
		const [refused, allowed] = await Promise.all([
			run([url]),
			run([url, "--allow-private", "--json"]),
		]);
		expect(refused).toEqual({
			status: 2,
			stdout: "",
			stderr: expect.stringContaining("--allow-private") as string,
		});
		const report = JSON.parse(allowed.stdout) as Report;
		expect(report.target).toBe(`${url}/`);
		// The page has no language.
		expect(report.summary.fail).toBe(1);
		expect(allowed.status).toBe(1);
	});

	it("explains itself", async () => {
		const [help, short, nothing] = await Promise.all([
			run(["--help"]),
			run(["--version"]),
			run([]),
		]);
		expect(help.status).toBe(0);
		expect(short).toMatchObject({status: 0, stdout: `${version}\n`});
		// Without arguments, the same text is an error.
		expect(nothing).toEqual({status: 2, stdout: "", stderr: help.stdout});
	});

	it.each([
		["a file that does not exist", ["missing.html"], "missing.html"],
		["an unknown option", ["--unknown"], "--unknown"],
		["two pages", ["a.html", "b.html"], "Usage"],
		["half an address", ["-", "--base-url", "example.com"], "example.com"],
	])("fails with a message for %s", async (_, args, message) => {
		const {status, stdout, stderr} = await run(args);
		expect({status, stdout}).toEqual({status: 2, stdout: ""});
		expect(stderr).toContain(message);
		expect(stderr).not.toContain("    at ");
	});
});
