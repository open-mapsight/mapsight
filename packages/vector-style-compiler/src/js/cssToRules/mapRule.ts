import type {Declaration, Rule} from "postcss";

import unique from "@mapsight/lib-js/array/unique";
import {isTruthy} from "@mapsight/lib-js/boolean";
import deepMerge from "@mapsight/lib-js/object/deep-extend";

import type {SourceLocator} from "../diagnostics/sourceLocator.ts";
import type {DeclarationProvenance, SourceRange} from "../diagnostics/types.ts";
import uniqueSerialized from "../helpers/uniqueSerialized.ts";
import type {DeclarationLeaf, DeclarationNode} from "./mapDeclaration.ts";
import mapDeclaration from "./mapDeclaration.ts";
import mapSelector, {type Selector} from "./mapSelector.ts";

const isDeclaration = (val: Rule["nodes"][number]): val is Declaration =>
	val.type === "decl";

const isRule = (val: Rule["nodes"][number]): val is Rule => val.type === "rule";

const isPropertyRule = (rule: Rule) => /^[A-Za-z_][\w-]*$/.test(rule.selector);

/** Provenance of a CSS rule, collected in diagnostics mode only. */
export type RuleSourceProvenance = {
	selector: string;
	source: SourceRange | null;
	css: SourceRange | null;
	selectors: Array<{text: string; selector: Selector}>;
	declarations: DeclarationProvenance[];
};

export type RuleMeta = {
	styleNames: string[];
	stateNames: string[];
	groupNames: string[];
	declarationNames: string[];
	styleProps: string[];
	stylePropExpressions: string[];
	volatileCalcExpressions: string[];
};

export type MappedRule = {
	conditions: Selector[];
	declarations: Record<string, DeclarationNode>;
	__meta: RuleMeta;
	/** Only present when compiled with diagnostics. */
	provenance?: RuleSourceProvenance;
};

function leafValue(node: DeclarationNode, path: string[]) {
	let current: DeclarationNode | DeclarationLeaf | undefined = node;
	for (const key of path) {
		current = (current as DeclarationNode | undefined)?.[key];
	}
	return current && "value" in current
		? (current as DeclarationLeaf).value
		: null;
}

function mapRuleDeclarations(
	rule: Rule,
	prefix: Array<string> = [],
	locator?: SourceLocator,
	provenance?: DeclarationProvenance[],
): Array<ReturnType<typeof mapDeclaration>> {
	const declarations =
		rule.nodes
			?.filter(isDeclaration)
			.map((declaration) => {
				const mapped = mapDeclaration(declaration, prefix);
				if (locator && provenance) {
					const path = [...prefix, ...declaration.prop.split("-")];
					provenance.push({
						property: path.join("-"),
						path,
						value: leafValue(mapped.declaration, path),
						cssValue: declaration.value,
						...locator.locate(declaration),
					});
				}
				return mapped;
			})
			.filter((a) => !!a) ?? [];

	const nestedDeclarations =
		rule.nodes
			?.filter(isRule)
			.filter(isPropertyRule)
			.flatMap((nestedRule) =>
				mapRuleDeclarations(
					nestedRule,
					[...prefix, nestedRule.selector],
					locator,
					provenance,
				),
			) ?? [];

	return [...declarations, ...nestedDeclarations];
}

export default function mapRule(
	rule: Rule,
	locator?: SourceLocator,
): MappedRule[] {
	const declarationProvenance: DeclarationProvenance[] | undefined = locator
		? []
		: undefined;
	const declarations = mapRuleDeclarations(
		rule,
		[],
		locator,
		declarationProvenance,
	);

	const mergedDeclaration: DeclarationNode = deepMerge(
		{},
		...declarations.map((a) => a.declaration),
	);

	// meta data
	const mergedDeclarationNames = unique(
		declarations.map((declaration) => declaration.__meta.name),
	);
	const mergedStyleProps = unique(
		declarations.flatMap((declaration) => declaration.__meta.styleProps),
	);
	const mergedStylePropExpressions = unique(
		declarations.flatMap(
			(declaration) => declaration.__meta.stylePropExpressions,
		),
	);
	const mergedVolatileCalcExpressions = unique(
		declarations.flatMap(
			(declaration) => declaration.__meta.volatileCalcExpressions,
		),
	);

	const selectors = uniqueSerialized(rule.selectors.map(mapSelector));
	const groupedSelectors: Record<string, Array<Selector>> = {};
	selectors.forEach((selector) => {
		const existing = groupedSelectors[selector.group];
		if (Array.isArray(existing)) {
			existing.push(selector);
		} else {
			groupedSelectors[selector.group] = [selector];
		}
	});

	const provenance: RuleSourceProvenance | undefined =
		locator && declarationProvenance
			? {
					selector: rule.selector,
					...locator.locate(rule),
					selectors: rule.selectors.map((text) => ({
						text,
						selector: mapSelector(text),
					})),
					declarations: declarationProvenance,
				}
			: undefined;

	return Object.keys(groupedSelectors).map((group): MappedRule => {
		const conditions = uniqueSerialized(groupedSelectors[group]!);
		const mergedStateNames = unique(
			conditions.flatMap((condition) => condition.__meta.stateNames),
		);
		const mergedConditionStyleProps = unique(
			conditions.flatMap((condition) => condition.__meta.styleProps),
		);
		const mergedConditionStylePropExpressions = unique(
			conditions.flatMap(
				(condition) => condition.__meta.stylePropExpressions,
			),
		);

		const mapped: MappedRule = {
			conditions: conditions,
			declarations: {
				[group]: mergedDeclaration,
			},

			__meta: {
				styleNames: unique(
					conditions
						.map((condition) => condition.style)
						.filter(isTruthy),
				),
				stateNames: [
					...unique(
						conditions
							.map((condition) => condition.state)
							.filter(isTruthy),
					),
					...mergedStateNames,
				],
				groupNames: unique(
					conditions.map((condition) => condition.group),
				),
				declarationNames: mergedDeclarationNames,
				styleProps: [...mergedConditionStyleProps, ...mergedStyleProps],
				stylePropExpressions: [
					...mergedConditionStylePropExpressions,
					...mergedStylePropExpressions,
				],
				volatileCalcExpressions: mergedVolatileCalcExpressions,
			},
		};
		if (provenance) {
			mapped.provenance = provenance;
		}
		return mapped;
	});
}
