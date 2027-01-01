import type {
	DeclarationLeaf,
	DeclarationNode,
} from "./cssToRules/mapDeclaration.ts";
import type {Check} from "./cssToRules/mapSelectorPart.ts";
import type {EvaluationStep} from "./diagnostics/types.ts";
import {
	type BlockTree,
	compileDeclarationBlock,
	toCommentText,
} from "./helpers/compileDeclarationBlock.ts";
import pathToExpression from "./helpers/pathToExpression.ts";
import type {Child, Tree, TreeLeaf} from "./rulesToTree.ts";

const dict = "abcdefghijklmnopqrstuvwxyz";
function aliasName(n: number): string {
	if (n < 1) throw new Error("n must be greater than 0");

	let result = "";
	let i = n;

	while (i > 0) {
		const j = (i - 1) % dict.length;

		// Prepend the character to fix the read-order direction
		result = dict[j] + result;

		// Divide instead of subtract to shift to the next base digit
		i = Math.floor((i - 1) / dict.length);
	}
	return `$${result}`;
}

function indent(depth: number = 0): [string, string, string] {
	return [
		"\n" + "\t".repeat(depth),
		"\n" + "\t".repeat(depth + 1),
		"\n" + "\t".repeat(depth + 2),
	];
}

function encodeDeclarationNode(
	node: DeclarationNode | DeclarationLeaf | null | undefined,
): BlockTree | null {
	if (!node) {
		return null;
	}

	return Object.fromEntries(
		Object.entries(node).map(([key, node]) => {
			if (node === null) {
				return ["value", null];
			}
			return [
				key,
				typeof node === "object"
					? encodeDeclarationNode(
							node as DeclarationNode | DeclarationLeaf,
						)
					: node,
			];
		}),
	);
}

function checkToExpression(check: Check, aliases?: Map<string, string>) {
	switch (check.type) {
		case "js":
			return check.expression;
		case "geometryType":
			return `geometryType == ${check.value}`;
		case "value": {
			const realProperty = pathToExpression(check.target, check.path);
			let property = realProperty;
			if (aliases) {
				if (aliases.has(property)) {
					property = aliases.get(property)! + `/* ${realProperty} */`;
				} else {
					const alias = aliasName(aliases.size + 1);
					aliases.set(property, alias);
					property = `${alias}/* ${realProperty} */`;
				}
			}

			return "value" in check
				? `${property} == ${check.value}`
				: property;
		}
	}
}

function checkToExpressionWithAlias(
	check: Check,
	aliases: Map<string, string>,
): string {
	const expression = checkToExpression(check, aliases);
	if (aliases.has(expression)) {
		return aliases.get(expression)!;
	}
	const alias = aliasName(aliases.size + 1);
	aliases.set(expression, alias);
	return alias;
}

function buildConditionExpression(child: Child, aliases: Map<string, string>) {
	const expressions = child.conditions.map((checks) => {
		const checkExpression = checks.map((check) => {
			const expression = checkToExpressionWithAlias(check, aliases);
			return check.negate ? `!${expression}` : expression;
		});

		return checkExpression.length > 1
			? `(${checkExpression.join(" && ")})`
			: checkExpression[0];
	});

	return expressions.length > 1
		? `(${expressions.join(" || ")})`
		: expressions[0];
}

/**
 * Alias-free JavaScript predicate with the same result as the `if` condition
 * generated for a conditional rule. Used by diagnostics to explain matches.
 */
export function conditionsToExpression(
	conditions: Array<Array<Check>>,
): string {
	const alternatives = conditions.map((checks) => {
		const expressions = checks.map((check) => {
			const expression = `(${checkToExpression(check)})`;
			return check.negate ? `!${expression}` : expression;
		});
		return expressions.length > 1
			? `(${expressions.join(" && ")})`
			: (expressions[0] ?? "true");
	});
	return alternatives.length > 1
		? `(${alternatives.join(" || ")})`
		: (alternatives[0] ?? "true");
}

const nonDefaultKeys = (record: object) =>
	Object.keys(record).filter((a) => a !== "default");

/**
 * Lists the blocks of the generated `declarationFunction` in execution
 * order. Requires a tree built with `trackRules`.
 */
export function treeToPlan(tree: Tree): EvaluationStep[] {
	const steps: EvaluationStep[] = [];

	const visitState = (style: string, state: string, leaf: TreeLeaf) => {
		if (leaf.declarations) {
			for (const ruleId of leaf.ruleIds ?? []) {
				steps.push({style, state, ruleId, condition: null});
			}
		}
		for (const child of leaf.children) {
			if (child.ruleId !== undefined) {
				steps.push({
					style,
					state,
					ruleId: child.ruleId,
					condition: conditionsToExpression(child.conditions),
					checks: child.conditions
						.flat()
						.map((check) => checkToExpression(check)),
				});
			}
		}
	};
	const visitStyle = (style: string, subTree: Tree[string]) => {
		if (subTree.default) {
			visitState(style, "default", subTree.default);
		}
		for (const state of nonDefaultKeys(subTree)) {
			visitState(style, state, subTree[state]!);
		}
	};

	if (tree.default) {
		visitStyle("default", tree.default);
	}
	for (const style of nonDefaultKeys(tree)) {
		visitStyle(style, tree[style]!);
	}

	return steps;
}

/** Comments added to the declaration program in diagnostics mode. */
export type ProgramAnnotations = {
	/** Before the unconditioned block of a style/state branch. */
	block?: (ruleIds: number[]) => string | undefined;
	/** Before the `if` of a conditional rule. */
	condition?: (ruleId: number) => string | undefined;
	/** Before an assignment; `path` starts with the style group. */
	declaration?: (ruleIds: number[], path: string[]) => string | undefined;
};

export default function treeToProgram(
	tree: Tree,
	target = "declaration",
	baseIndent = 0,
	annotations?: ProgramAnnotations,
) {
	let declarationCounter = 0;
	const annotate = target === "declaration" ? annotations : undefined;
	const ruleIdsOf = (subTree: Child | TreeLeaf) =>
		"ruleId" in subTree && subTree.ruleId !== undefined
			? [subTree.ruleId]
			: ("ruleIds" in subTree && subTree.ruleIds) || [];

	function programDeclarationBody(
		subTree: Child | TreeLeaf,
		depth: number,
		aliases: Map<string, string>,
	) {
		const [_] = indent(depth);

		let result = "";
		declarationCounter++;

		if (target === "hash") {
			result += `${_}h(${declarationCounter});`;

			if (subTree.stylePropExpressions) {
				subTree.stylePropExpressions.forEach((stylePropExpression) => {
					let alias: string;
					if (aliases.has(stylePropExpression)) {
						alias = aliases.get(stylePropExpression)!;
					} else {
						alias = aliasName(aliases.size + 1);
						aliases.set(stylePropExpression, alias);
					}

					result += `${_}h('@' + createHash(${alias}));`;
				});
			}
		}

		if (target === "volatileHash") {
			if (subTree.volatileCalcExpressions) {
				subTree.volatileCalcExpressions.forEach(
					(volatileCalcExpression) => {
						result += `${_}parts.push(String(${volatileCalcExpression}));`;
					},
				);
			}
		}

		if (target === "declaration") {
			const block = encodeDeclarationNode(subTree.declarations);
			if (block) {
				const describe = annotate?.declaration;
				result += compileDeclarationBlock(
					block,
					"d",
					_,
					describe
						? (path) => describe(ruleIdsOf(subTree), path)
						: undefined,
				);
			}
		}

		return result;
	}

	function stateToProgram(subTree: Tree[string][string], depth = 0) {
		const [_] = indent(depth);
		const aliases = new Map<string, string>();
		let program = "";
		if (subTree.declarations) {
			const note = annotate?.block?.(ruleIdsOf(subTree));
			if (note) {
				program += `${_}/* ${toCommentText(note)} */`;
			}
			program += programDeclarationBody(subTree, depth, aliases);
		}

		if (subTree.children) {
			const programParts = subTree.children.map((child): string => {
				const expression = buildConditionExpression(child, aliases);
				const note =
					child.ruleId !== undefined
						? annotate?.condition?.(child.ruleId)
						: undefined;
				const prefix = note ? `/* ${toCommentText(note)} */${_}` : "";
				return `${prefix}if (${expression}) {${programDeclarationBody(child, depth + 2, aliases)}${_}}`;
			});

			if (programParts.length) {
				program += `${_}${programParts.join(_)}`;
			}
		}

		const aliasesPrograms = Array.from(aliases.entries()).map(
			([expression, alias]) => `const ${alias} = ${expression};`,
		);

		if (aliasesPrograms.length) {
			program = `${_}{${_}${aliasesPrograms.join(_)}${_}${program}${_}}`;
		}

		return program;
	}

	function styleToProgram(subTree: Tree[string], depth = 0) {
		const cases = Object.keys(subTree).filter((a) => a !== "default");
		const [_, __, ___] = indent(depth);

		return (
			(subTree.default ? stateToProgram(subTree.default, depth) : "") +
			(cases.length
				? `${_}switch (state) {${cases
						.map((a) => {
							// Always brace case bodies so `const` bindings do not collide
							// across cases in the same switch (TDZ / redeclare errors).
							const body = stateToProgram(subTree[a]!, depth + 2);
							return `${__}case '${a}': {${body}${__}}${___}break;`;
						})
						.join("")}${_}}`
				: "")
		);
	}

	function stylesToProgram(rootTree: Tree, depth = 0) {
		const cases = Object.keys(rootTree).filter((a) => a !== "default");
		const [_, __, ___] = indent(depth);

		return (
			(rootTree.default ? styleToProgram(rootTree.default, depth) : "") +
			(cases.length
				? `${_}switch (style) {${cases
						.map((a) => {
							const body = styleToProgram(
								rootTree[a]!,
								depth + 2,
							);
							return `${__}case '${a}': {${body}${__}}${___}break;`;
						})
						.join("")}${_}}`
				: "")
		);
	}

	return stylesToProgram(tree, baseIndent);
}
