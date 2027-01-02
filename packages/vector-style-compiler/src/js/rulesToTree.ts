import type {Rules} from "./cssToRules.ts";
import type {DeclarationNode} from "./cssToRules/mapDeclaration.ts";
import type {Check} from "./cssToRules/mapSelectorPart.ts";
import deepExtend from "./helpers/deepExtend.ts";

export type TreeLeaf = {
	declarations?: DeclarationNode;
	children: Child[];
	stylePropExpressions?: Array<string>;
	volatileCalcExpressions?: Array<string>;
	/** Rules merged into `declarations`, in merge order (only with `trackRules`). */
	ruleIds?: number[];
};

export type Child = {
	conditions: Array<Array<Check>>;
	declarations?: DeclarationNode;
	stylePropExpressions?: Array<string>;
	volatileCalcExpressions?: Array<string>;
	/** Rule of this conditional block (only with `trackRules`). */
	ruleId?: number;
};

export type Tree = {
	[style: string]: {
		[state: string]: TreeLeaf;
	};
};

export type RulesToTreeOptions = {
	/** Record which rule produced each tree node (diagnostics mode). */
	trackRules?: boolean;
};

export default function rulesToTree(
	rules: Rules["rules"],
	{trackRules = false}: RulesToTreeOptions = {},
) {
	const tree: Tree = {};

	rules.forEach((rule, ruleIndex) => {
		const ruleTree: Record<
			string,
			Record<string, Array<Array<Check>>>
		> = {};
		// In a list like `#a, #a [x=1]`, the first selector always applies.
		const unconditional = new Set<string>();

		rule.conditions.forEach((condition) => {
			const style = condition.style || "default";
			const state = condition.state || "default";

			ruleTree[style] ??= {};
			ruleTree[style][state] ??= [];

			if (condition.checks) {
				ruleTree[style][state].push(condition.checks);
			} else {
				unconditional.add(JSON.stringify([style, state]));
			}
		});

		Object.keys(ruleTree).forEach((style) => {
			const sub = ruleTree[style];
			if (!sub) {
				return;
			}

			const styleTree = tree[style] || {};
			Object.keys(sub).forEach((state) => {
				const stateTree: Tree[string][string] = styleTree[state] ?? {
					children: [],
				};

				const conditions = sub[state];
				if (conditions?.length) {
					const child: Child = {
						conditions: conditions,
						declarations: rule.declarations,
						stylePropExpressions: rule.__meta.stylePropExpressions,
						volatileCalcExpressions:
							rule.__meta.volatileCalcExpressions,
					};
					if (trackRules) {
						child.ruleId = ruleIndex;
					}
					stateTree.children.push(child);
					styleTree[state] = stateTree;
					if (!unconditional.has(JSON.stringify([style, state]))) {
						return;
					}
				}
				if (trackRules) {
					(stateTree.ruleIds ??= []).push(ruleIndex);
				}
				stateTree.stylePropExpressions = (
					stateTree.stylePropExpressions || []
				).concat(rule.__meta.stylePropExpressions);
				stateTree.volatileCalcExpressions = (
					stateTree.volatileCalcExpressions || []
				).concat(rule.__meta.volatileCalcExpressions);

				stateTree.declarations = deepExtend(
					stateTree.declarations || {},
					// Every style in the selector list merges later rules into its own copy.
					structuredClone(rule.declarations),
				);

				styleTree[state] = stateTree;
			});
			tree[style] = styleTree;
		});
	});

	return tree;
}
