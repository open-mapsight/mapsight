import {execFileSync} from "node:child_process";

/** What users of a package install. */
const RUNTIME_FIELDS = [
	"dependencies",
	"peerDependencies",
	"optionalDependencies",
] as const;

const DEPENDENCY_FIELDS = [...RUNTIME_FIELDS, "devDependencies"] as const;

type PackageJson = {
	name?: string;
	private?: boolean;
} & Partial<Record<(typeof DEPENDENCY_FIELDS)[number], Record<string, string>>>;

export type DependencyBump = {
	name: string;
	from: string;
	to: string;
	kind: "major" | "minor" | "patch" | "unknown";
};

export type PackageBumps = {
	packageName: string;
	isPrivate: boolean;
	bumps: DependencyBump[];
};

function git(cwd: string, ...args: string[]): string {
	return execFileSync("git", args, {cwd, encoding: "utf8"});
}

function readFile(cwd: string, sha: string, file: string): string | null {
	try {
		return execFileSync("git", ["show", `${sha}:${file}`], {
			cwd,
			encoding: "utf8",
			stdio: ["ignore", "pipe", "ignore"],
		});
	} catch {
		return null;
	}
}

/** Reads the `catalog:` block of `pnpm-workspace.yaml`. */
export function parseCatalog(workspaceYaml: string): Map<string, string> {
	const catalog = new Map<string, string>();
	const [, block = ""] =
		workspaceYaml.match(/^catalog:[ \t]*\n((?:[ \t].*\n?|\s*\n)*)/m) ?? [];
	for (const line of block.split("\n")) {
		const entry = line.match(
			/^\s+(["']?)([^"'#]+)\1:\s+(["']?)(.+?)\3\s*$/,
		);
		if (entry) {
			catalog.set(entry[2]!, entry[4]!);
		}
	}
	return catalog;
}

/** Strip a leading ^/~ and read leading major.minor.patch. */
function parseCoreVersion(range: string): [number, number, number] | null {
	const match = range
		.trim()
		.replace(/^[\^~]/, "")
		.match(/^(\d+)\.(\d+)\.(\d+)/);
	if (!match) {
		return null;
	}
	return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function bumpKind(from: string, to: string): DependencyBump["kind"] {
	const a = parseCoreVersion(from);
	const b = parseCoreVersion(to);
	if (!a || !b) {
		return "unknown";
	}
	if (a[0] !== b[0]) {
		return "major";
	}
	if (a[1] !== b[1]) {
		return "minor";
	}
	if (a[2] !== b[2]) {
		return "patch";
	}
	return "unknown";
}

/** A dependency that was added or removed is a change of unknown kind. */
function compareRanges(
	before: Map<string, string>,
	after: Map<string, string>,
): DependencyBump[] {
	return [...new Set([...before.keys(), ...after.keys()])]
		.sort()
		.filter((name) => before.get(name) !== after.get(name))
		.map((name) => {
			const from = before.get(name);
			const to = after.get(name);
			return {
				name,
				from: from ?? "(none)",
				to: to ?? "(removed)",
				kind: from && to ? bumpKind(from, to) : "unknown",
			};
		});
}

/**
 * Lists the workspace packages whose dependencies differ between two commits.
 *
 * Changes in a `package.json` count for all of its fields. Changes in the
 * catalog of `pnpm-workspace.yaml` count for packages that need the dependency
 * at runtime: nearly every package takes its development tools from there, and
 * releasing all of them for a new test runner helps nobody.
 */
export function findDependencyBumps(
	baseSha: string,
	{head = "HEAD", cwd = process.cwd()} = {},
): PackageBumps[] {
	const mergeBase = git(cwd, "merge-base", baseSha, head).trim();
	return compareDependencyTrees(cwd, mergeBase, head);
}

/** Compare snapshots after resolving the common ancestor. */
export function compareDependencyTrees(
	cwd: string,
	base: string,
	head: string,
): PackageBumps[] {
	const [catalogBefore, catalogAfter] = [base, head].map((sha) =>
		parseCatalog(readFile(cwd, sha, "pnpm-workspace.yaml") ?? ""),
	) as [Map<string, string>, Map<string, string>];
	const packageJsonPaths = git(cwd, "ls-tree", "-r", "--name-only", head)
		.split("\n")
		.filter((file) =>
			/^(packages|apps|starters)\/[^/]+\/package\.json$/.test(file),
		);

	return packageJsonPaths.flatMap((file) => {
		const before = JSON.parse(
			readFile(cwd, base, file) ?? "{}",
		) as PackageJson;
		const after = JSON.parse(
			readFile(cwd, head, file) ?? "{}",
		) as PackageJson;
		if (!after.name) {
			return [];
		}

		const fromCatalog = new Set(
			RUNTIME_FIELDS.flatMap((field) =>
				Object.entries(after[field] ?? {}).flatMap(([name, range]) =>
					range === "catalog:" ? [name] : [],
				),
			),
		);
		const pick = (catalog: Map<string, string>) =>
			new Map(
				[...fromCatalog].flatMap((name) => {
					const range = catalog.get(name);
					return range ? [[name, range] as const] : [];
				}),
			);

		const fieldBumps = DEPENDENCY_FIELDS.flatMap((field) =>
			compareRanges(
				new Map(Object.entries(before[field] ?? {})),
				new Map(Object.entries(after[field] ?? {})),
			),
		);
		const seen = new Set<string>();
		const uniqueFieldBumps = fieldBumps
			.filter((bump) => {
				const key = `${bump.name}\0${bump.from}\0${bump.to}`;
				if (seen.has(key)) {
					return false;
				}
				seen.add(key);
				return true;
			})
			.sort((a, b) => a.name.localeCompare(b.name));

		const bumps = [
			...uniqueFieldBumps,
			...compareRanges(pick(catalogBefore), pick(catalogAfter)),
		];
		return bumps.length > 0
			? [
					{
						packageName: after.name,
						isPrivate: after.private === true,
						bumps,
					},
				]
			: [];
	});
}
