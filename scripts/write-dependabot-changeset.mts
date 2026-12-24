import {
	existsSync,
	mkdirSync,
	readFileSync,
	readdirSync,
	unlinkSync,
	writeFileSync,
} from "node:fs";
import path from "node:path";

import {type DependencyBump, findDependencyBumps} from "./dependency-bumps.mts";

const baseShaEnv = process.env.BASE_SHA;
const prNumberEnv = process.env.PR_NUMBER;
const repository = process.env.GITHUB_REPOSITORY ?? "open-mapsight/mapsight";

if (!baseShaEnv || !prNumberEnv) {
	console.error("BASE_SHA and PR_NUMBER are required.");
	process.exit(1);
}

const repoRoot = process.cwd();
const changesetDir = path.join(repoRoot, ".changeset");
const prefix = `dependabot-${prNumberEnv}`;

function packageSlug(packageName: string): string {
	return packageName.replace(/^@/, "").replace(/\//g, "-");
}

function changesetPathFor(packageName: string): string {
	return path.join(changesetDir, `${prefix}-${packageSlug(packageName)}.md`);
}

function buildSummary(
	pullRequestNumber: string,
	repo: string,
	bumps: DependencyBump[],
): string {
	const url = `https://github.com/${repo}/pull/${pullRequestNumber}`;
	const header = `Bump dependencies from Dependabot ([#${pullRequestNumber}](${url})):`;
	const lines = bumps.map(
		(bump) =>
			`- \`${bump.name}\` \`${bump.from}\` → \`${bump.to}\` (${bump.kind})`,
	);
	return [header, "", ...lines].join("\n");
}

function removeStaleDependabotChangesets(keepPaths: Set<string>): void {
	if (!existsSync(changesetDir)) {
		return;
	}

	for (const entry of readdirSync(changesetDir)) {
		if (entry !== `${prefix}.md` && !entry.startsWith(`${prefix}-`)) {
			continue;
		}
		const absolutePath = path.join(changesetDir, entry);
		if (keepPaths.has(absolutePath)) {
			continue;
		}
		unlinkSync(absolutePath);
		console.log(`Removed stale changeset: .changeset/${entry}`);
	}
}

mkdirSync(changesetDir, {recursive: true});

const writtenPaths = new Set<string>();
let wroteCount = 0;

for (const {packageName, bumps} of findDependencyBumps(baseShaEnv)) {
	const targetPath = changesetPathFor(packageName);
	const contents = `---
"${packageName}": patch
---

${buildSummary(prNumberEnv, repository, bumps)}
`;

	writtenPaths.add(targetPath);

	if (
		existsSync(targetPath) &&
		readFileSync(targetPath, "utf8") === contents
	) {
		console.log(
			`Changeset already up to date: ${path.relative(repoRoot, targetPath)}`,
		);
		continue;
	}

	writeFileSync(targetPath, contents);
	wroteCount += 1;
	console.log(
		`Wrote ${path.relative(repoRoot, targetPath)} (${bumps.length} dependency change(s)).`,
	);
}

removeStaleDependabotChangesets(writtenPaths);

if (writtenPaths.size === 0) {
	console.log(
		"No versionable dependency changes detected; skipping changeset.",
	);
	process.exit(0);
}

if (wroteCount === 0) {
	console.log("All Dependabot changesets already up to date.");
}
