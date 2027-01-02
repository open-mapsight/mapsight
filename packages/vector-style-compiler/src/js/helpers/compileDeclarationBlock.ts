export type NodeValue = {value: string | number | boolean | null};

export type BlockTree = {
	[property: string]: BlockTree | NodeValue | null;
};

const isValueNode = (node: unknown): node is NodeValue =>
	node !== null &&
	typeof node === "object" &&
	"value" in node &&
	(node.value === null || typeof node.value !== "object");

const getPropertyAccess = (key: string): string => {
	const isValidIdentifier = /^[a-zA-Z_$][0-9a-zA-Z_$]*$/.test(key);
	return isValidIdentifier ? `.${key}` : `["${key}"]`;
};

/** Makes arbitrary text safe to embed in a block comment. */
export const toCommentText = (text: string) =>
	text.replace(/\*\//g, "*\\/").replace(/[\r\n]+/g, " ");

/**
 * Compiles a parsed Style AST block into highly optimized JS assignments.
 * @param ast The parsed style block
 * @param rootName The name of the base object (default: "declaration")
 * @param indent String used for indentation
 * @param annotate Optional comment for an assignment, by declaration path
 *   (diagnostics mode). The comment is emitted on its own line.
 */
export function compileDeclarationBlock(
	ast: BlockTree,
	rootName: string = "declaration",
	indent: string = "  ",
	annotate?: (path: string[]) => string | undefined,
): string {
	const lines: string[] = [];

	function traverse(node: BlockTree, parentRef: string, path: string[]) {
		for (const [key, child] of Object.entries(node)) {
			const access = getPropertyAccess(key);

			if (annotate && (child === null || isValueNode(child))) {
				const note = annotate([...path, key]);
				if (note) {
					lines.push(`${indent}/* ${toCommentText(note)} */`);
				}
			}

			if (child === null) {
				lines.push(`${indent}${parentRef}${access} = null;`);
				continue;
			}

			if (isValueNode(child)) {
				lines.push(
					`${indent}${parentRef}${access} = { value: ${child.value} };`,
				);
			} else {
				const newPath = [...path, key];
				const cacheVar =
					"_" +
					newPath
						.map((p) => p.replace(/[^a-zA-Z0-9]/g, ""))
						.join("_");

				lines.push(
					`${indent}const ${cacheVar} = (${indent}${parentRef}${access} ??= {});`,
				);

				traverse(child, cacheVar, newPath);
			}
		}
	}

	traverse(ast, rootName, []);
	return lines.join("");
}
