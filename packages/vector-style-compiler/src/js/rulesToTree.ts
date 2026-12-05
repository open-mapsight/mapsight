import deepExtend from "@mapsight/lib-js/object/deep-extend";

import type {Rules} from "./cssToRules.ts";
import type {DeclarationNode} from "./cssToRules/mapDeclaration.ts";
import type {Check} from "./cssToRules/mapSelectorPart.ts";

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

		rule.conditions.forEach((condition) => {
			const style = condition.style || "default";
			const state = condition.state || "default";

			ruleTree[style] ??= {};
			ruleTree[style][state] ??= [];

			if (condition.checks) {
				ruleTree[style][state].push(condition.checks);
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
					return;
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
					rule.declarations,
				);

				styleTree[state] = stateTree;
			});
			tree[style] = styleTree;
		});
	});

	return tree;
}
