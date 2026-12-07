import {
	existsSync,
	lstatSync,
	readFileSync,
	readdirSync,
	statSync,
} from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** Mirrors the `packages` globs in pnpm-workspace.yaml. */
const WORKSPACE_DIRS = ["packages", "apps", "starters"] as const;

const LICENSE_FILE = "LICENSE";

type WorkspacePackage = {
	dir: string;
	name: string;
};

function relativePath(filePath: string): string {
	return path.relative(ROOT, filePath).split(path.sep).join("/");
}

function findPublishablePackages(): Array<WorkspacePackage> {
	const packages: Array<WorkspacePackage> = [];

	for (const workspaceDir of WORKSPACE_DIRS) {
		const workspaceRoot = path.join(ROOT, workspaceDir);
		if (!existsSync(workspaceRoot)) {
			continue;
		}

		for (const entry of readdirSync(workspaceRoot)) {
			const dir = path.join(workspaceRoot, entry);
			const packageJsonPath = path.join(dir, "package.json");
			if (!statSync(dir).isDirectory() || !existsSync(packageJsonPath)) {
				continue;
			}

			const {name, private: isPrivate} = JSON.parse(
				readFileSync(packageJsonPath, "utf8"),
			) as {name: string; private?: boolean};
			if (isPrivate !== true) {
				packages.push({dir, name});
			}
		}
	}

	return packages;
}

function findViolation(
	pkg: WorkspacePackage,
	rootLicense: Buffer,
): string | null {
	const licensePath = path.join(pkg.dir, LICENSE_FILE);
	const location = `${pkg.name} (${relativePath(licensePath)})`;
	const stats = lstatSync(licensePath, {throwIfNoEntry: false});

	if (!stats) {
		return `${location}: missing`;
	}

	// npm pack skips symlinks, so the copy must be a regular file.
	if (!stats.isFile()) {
		return `${location}: not a regular file`;
	}

	if (!readFileSync(licensePath).equals(rootLicense)) {
		return `${location}: differs from the root ${LICENSE_FILE}`;
	}

	return null;
}

function main() {
	const rootLicense = readFileSync(path.join(ROOT, LICENSE_FILE));
	const failures: Array<string> = [];

	for (const pkg of findPublishablePackages()) {
		const violation = findViolation(pkg, rootLicense);
		if (violation) {
			failures.push(violation);
		}
	}

	if (failures.length > 0) {
		console.error("Package license check failed:\n");
		for (const failure of failures) {
			console.error(`- ${failure}`);
		}
		console.error(
			`\nEvery non-private workspace package must ship a copy of the root ${LICENSE_FILE}. ` +
				`Copy it into each listed package directory.`,
		);
		process.exitCode = 1;
		return;
	}

	console.log("Package license check passed.");
}

main();
