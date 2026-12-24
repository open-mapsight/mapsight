import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import path from "node:path";
import {after, before, beforeEach, describe, it} from "node:test";

import {findDependencyBumps, parseCatalog} from "./dependency-bumps.mts";

describe("parseCatalog", () => {
	it("reads only the catalog block", () => {
		assert.deepEqual(
			parseCatalog(`packages:
  - "packages/*"
catalog:
  "ol": "^10.11.0"
  # a comment
  lodash: ^4.18.1
  '@types/node': '^24.19.5'
overrides:
  "sass": "1.109.0"
`),
			new Map([
				["ol", "^10.11.0"],
				["lodash", "^4.18.1"],
				["@types/node", "^24.19.5"],
			]),
		);
		assert.equal(parseCatalog("packages: []\n").size, 0);
	});
});

describe("findDependencyBumps", () => {
	let repo = "";
	const git = (...args: string[]) =>
		execFileSync("git", args, {cwd: repo, encoding: "utf8"}).trim();
	const write = (file: string, content: string) => {
		mkdirSync(path.dirname(path.join(repo, file)), {recursive: true});
		writeFileSync(path.join(repo, file), content);
	};
	const writePackage = (name: string, content: Record<string, unknown>) =>
		write(
			`packages/${name}/package.json`,
			JSON.stringify({name, ...content}),
		);
	const writeCatalog = (ol: string, vitest: string) =>
		write(
			"pnpm-workspace.yaml",
			`catalog:\n  "ol": "${ol}"\n  "vitest": "${vitest}"\n`,
		);
	const commit = () => {
		git("add", "-A");
		git(
			...["-c", "user.name=test", "-c", "user.email=test@example.org"],
			...["-c", "commit.gpgsign=false", "-c", "core.hooksPath=/dev/null"],
			...["commit", "-qm", "test"],
		);
		return git("rev-parse", "HEAD");
	};
	const bumps = (baseSha: string) =>
		findDependencyBumps(baseSha, {cwd: repo});
	let base = "";

	before(() => {
		repo = mkdtempSync(path.join(tmpdir(), "dependency-bumps-"));
		git("init", "-q");
	});
	after(() => rmSync(repo, {recursive: true, force: true}));
	beforeEach(() => {
		writeCatalog("^10.11.0", "^5.1.0");
		writePackage("map", {
			dependencies: {ol: "catalog:", zod: "^4.6.6"},
			devDependencies: {vitest: "catalog:", vite: "^8.4.1"},
		});
		writePackage("tool", {private: true, dependencies: {zod: "^4.6.6"}});
		write("README.md", String(Math.random()));
		base = commit();
	});

	it("finds changed ranges in every field of a package", () => {
		writePackage("map", {
			dependencies: {ol: "catalog:", lodash: "^4.18.1"},
			devDependencies: {vitest: "catalog:", vite: "^9.0.0"},
		});
		writePackage("tool", {private: true, dependencies: {zod: "^4.6.7"}});
		commit();

		const none = "(none)";
		assert.deepEqual(bumps(base), [
			{
				packageName: "map",
				isPrivate: false,
				bumps: [
					{
						name: "lodash",
						from: none,
						to: "^4.18.1",
						kind: "unknown",
					},
					{name: "vite", from: "^8.4.1", to: "^9.0.0", kind: "major"},
					{
						name: "zod",
						from: "^4.6.6",
						to: "(removed)",
						kind: "unknown",
					},
				],
			},
			{
				packageName: "tool",
				isPrivate: true,
				bumps: [
					{name: "zod", from: "^4.6.6", to: "^4.6.7", kind: "patch"},
				],
			},
		]);
	});

	it("finds packages that need a changed catalog entry at runtime", () => {
		writeCatalog("^10.12.0", "^5.2.0");
		commit();

		assert.deepEqual(bumps(base), [
			{
				packageName: "map",
				isPrivate: false,
				bumps: [
					{
						name: "ol",
						from: "^10.11.0",
						to: "^10.12.0",
						kind: "minor",
					},
				],
			},
		]);
	});

	it("ignores catalog entries that are only used for development", () => {
		writeCatalog("^10.11.0", "^6.0.0");
		commit();

		assert.deepEqual(bumps(base), []);
	});

	it("finds a peerDependencies bump even when devDependencies lists the same package", () => {
		writePackage("ui", {
			peerDependencies: {react: "^19.0.0"},
			devDependencies: {react: "catalog:"},
		});
		const uiBase = commit();

		writePackage("ui", {
			peerDependencies: {react: "^19.1.0"},
			devDependencies: {react: "catalog:"},
		});
		commit();

		assert.deepEqual(bumps(uiBase), [
			{
				packageName: "ui",
				isPrivate: false,
				bumps: [
					{
						name: "react",
						from: "^19.0.0",
						to: "^19.1.0",
						kind: "minor",
					},
				],
			},
		]);
	});
});
