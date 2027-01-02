import {execFileSync} from "node:child_process";
import {existsSync, readdirSync} from "node:fs";
import path from "node:path";

import {findDependencyBumps} from "./dependency-bumps.mts";

const eventName =
	process.env.EVENT_NAME ?? process.env.GITHUB_EVENT_NAME ?? "push";
const prBaseSha = process.env.PR_BASE_SHA;
const prNumber = process.env.PR_NUMBER;
const prUser = process.env.PR_USER;

const dependencyFilePattern =
	/^(package\.json|pnpm-lock\.yaml|pnpm-workspace\.yaml|.+\/package\.json)$/;

function gitDiffNameOnly(baseSha: string): string[] {
	const output = execFileSync(
		"git",
		["diff", "--name-only", `${baseSha}...HEAD`],
		{encoding: "utf8"},
	);
	return output
		.split("\n")
		.map((line) => line.trim())
		.filter(Boolean);
}

function isDependencyOnlyPullRequest(baseSha: string): boolean {
	const changedFiles = gitDiffNameOnly(baseSha);
	if (changedFiles.length === 0) {
		return false;
	}

	return changedFiles.every((file) => dependencyFilePattern.test(file));
}

function runChangesetStatus(): void {
	execFileSync("pnpm", ["changeset", "status", "--since=main"], {
		stdio: "inherit",
	});
}

if (eventName !== "pull_request") {
	runChangesetStatus();
	process.exit(0);
}

if (!prBaseSha || !prNumber || !prUser) {
	console.error(
		"PR_BASE_SHA, PR_NUMBER, and PR_USER are required for pull_request events.",
	);
	process.exit(1);
}

if (prUser === "dependabot[bot]" && isDependencyOnlyPullRequest(prBaseSha)) {
	const changesetDir = path.join(".changeset");
	const prefix = `dependabot-${prNumber}`;
	const hasDependabotChangeset =
		existsSync(changesetDir) &&
		readdirSync(changesetDir).some(
			(entry) =>
				entry === `${prefix}.md` || entry.startsWith(`${prefix}-`),
		);

	if (hasDependabotChangeset) {
		runChangesetStatus();
		process.exit(0);
	}

	const packages = findDependencyBumps(prBaseSha)
		.filter(({isPrivate}) => !isPrivate)
		.map(({packageName}) => packageName);
	if (packages.length > 0) {
		console.log(
			`::error::This update changes dependencies of ${packages.join(", ")} but has no changeset, so it would not be released.`,
		);
		console.log(
			`The "Dependabot changeset" workflow adds one. If it did not run, check out this pull request and commit the result of:

BASE_SHA=origin/main PR_NUMBER=${prNumber} node scripts/write-dependabot-changeset.mts`,
		);
		process.exit(1);
	}

	console.log("No published package changes its dependencies.");
	process.exit(0);
}

runChangesetStatus();
