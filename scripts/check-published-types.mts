/**
 * Every module that the built type declarations of a published package import
 * must come with that package. Otherwise the types turn into `any` for users,
 * or their build fails if they check libraries. Needs a build.
 */
import {globSync, readFileSync} from "node:fs";
import {isBuiltin} from "node:module";
import path from "node:path";

import ts from "typescript";

type PackageJson = {
	name: string;
	private?: boolean;
	dependencies?: Record<string, string>;
	peerDependencies?: Record<string, string>;
};

const ROOT = path.resolve(import.meta.dirname, "..");

/** TypeScript users install the types of React themselves. */
const PROVIDED_BY_USER = new Set(["@types/react", "@types/react-dom"]);

const COMPILER_OPTIONS: ts.CompilerOptions = {
	module: ts.ModuleKind.ESNext,
	moduleResolution: ts.ModuleResolutionKind.Bundler,
};

/** The package that has the types of an imported module, if any. */
function findTypesPackage(specifier: string, importingFile: string) {
	const {resolvedModule} = ts.resolveModuleName(
		specifier,
		importingFile,
		COMPILER_OPTIONS,
		ts.sys,
	);
	return resolvedModule?.extension.endsWith("ts")
		? resolvedModule.packageId?.name
		: undefined;
}

const problems: string[] = [];
let checkedFiles = 0;

for (const manifest of globSync("packages/*/package.json", {cwd: ROOT})) {
	const dir = path.join(ROOT, path.dirname(manifest));
	const pkg = JSON.parse(
		readFileSync(path.join(ROOT, manifest), "utf8"),
	) as PackageJson;
	if (pkg.private) {
		continue;
	}
	const declarations = globSync("dist/**/*.d.ts", {cwd: dir});
	checkedFiles += declarations.length;
	const provided = new Set([
		pkg.name,
		...Object.keys(pkg.dependencies ?? {}),
		...Object.keys(pkg.peerDependencies ?? {}),
		...PROVIDED_BY_USER,
	]);
	const reported = new Set<string>();
	for (const file of declarations) {
		const absoluteFile = path.join(dir, file);
		const {importedFiles} = ts.preProcessFile(
			readFileSync(absoluteFile, "utf8"),
		);
		for (const {fileName: specifier} of importedFiles) {
			if (/^[.#]/.test(specifier) || isBuiltin(specifier)) {
				continue;
			}
			const typesPackage = findTypesPackage(specifier, absoluteFile);
			if (typesPackage && provided.has(typesPackage)) {
				continue;
			}
			const wanted = typesPackage ?? `the types of "${specifier}"`;
			if (!reported.has(wanted)) {
				reported.add(wanted);
				problems.push(`${pkg.name}: ${file} needs ${wanted}`);
			}
		}
	}
}

if (problems.length > 0) {
	const list = problems.map((problem) => `  - ${problem}`).join("\n");
	console.error(
		`Published types refer to packages that users do not get:\n\n${list}\n\nMove them to "dependencies", or keep them out of the public types.`,
	);
	process.exitCode = 1;
} else if (checkedFiles === 0) {
	// Not an error: CI builds only the packages that a pull request affects.
	console.log("Published types: nothing to check, no package is built.");
} else {
	console.log(
		`Published types: all packages imported by ${checkedFiles} files are declared.`,
	);
}
