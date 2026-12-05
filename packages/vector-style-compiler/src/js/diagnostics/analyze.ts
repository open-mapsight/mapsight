import cssToRules, {type Rules} from "../cssToRules.ts";
import type {MappedRule} from "../cssToRules/mapRule.ts";
import {findImageTypeIssues} from "../findStyleWarnings.ts";
import rulesToTree, {type Tree} from "../rulesToTree.ts";
import {conditionsToExpression, treeToPlan} from "../treeToProgram.ts";
import {formatSourceRange} from "./errors.ts";
import {
	type SourceLocatorOptions,
	createSourceLocator,
} from "./sourceLocator.ts";
import type {
	ConditionProvenance,
	DeclarationProvenance,
	RelatedSource,
	RuleProvenance,
	StyleDiagnostic,
	StyleProvenance,
} from "./types.ts";

export type AnalyzeOptions = SourceLocatorOptions;

export type StyleAnalysis = {
	rules: Rules;
	tree: Tree;
	provenance: StyleProvenance;
};

function ruleGroup(rule: MappedRule) {
	return Object.keys(rule.declarations)[0] ?? "default";
}

function toRuleProvenance(rule: MappedRule, id: number): RuleProvenance {
	const source = rule.provenance;
	const conditions = rule.conditions.map((condition): ConditionProvenance => {
		const serialized = JSON.stringify(condition);
		const selector =
			source?.selectors.find(
				(candidate) =>
					JSON.stringify(candidate.selector) === serialized,
			)?.text ??
			source?.selector ??
			"";
		return {
			selector,
			group: condition.group,
			...(condition.style !== undefined && {style: condition.style}),
			...(condition.state !== undefined && {state: condition.state}),
			...(condition.checks && {checks: condition.checks}),
			expression: condition.checks
				? conditionsToExpression([condition.checks])
				: null,
		};
	});

	return {
		id,
		selector: source?.selector ?? "",
		group: ruleGroup(rule),
		source: source?.source ?? null,
		css: source?.css ?? null,
		conditions,
		declarations: source?.declarations ?? [],
	};
}

/** Finds the declaration of `property` in a rule; the last one wins in the compiler. */
export function findDeclaration(
	rule: RuleProvenance | undefined,
	property: string,
): DeclarationProvenance | undefined {
	return rule?.declarations.findLast(
		(declaration) => declaration.property === property,
	);
}

function missingImageTypeDiagnostics(
	rules: Rules["rules"],
	provenance: RuleProvenance[],
): StyleDiagnostic[] {
	return findImageTypeIssues(rules).map((issue) => {
		const related: RelatedSource[] = [];
		const ruleIds = new Set<number>();
		for (const [property, propertyRuleIds] of issue.properties) {
			for (const ruleId of propertyRuleIds) {
				ruleIds.add(ruleId);
				const declaration = findDeclaration(
					provenance[ruleId],
					property,
				);
				related.push({
					message: `${property} has no effect without image-type`,
					source: declaration?.source ?? null,
					ruleId,
					property,
				});
			}
		}
		const firstRule = provenance[[...ruleIds][0] ?? -1];
		if (firstRule) {
			related.push({
				message: `Add "image-type: circle;" (or "icon") to ${firstRule.selector}`,
				source: firstRule.source,
				ruleId: firstRule.id,
			});
		}

		return {
			code: "missing-image-type",
			severity: "warning",
			message: issue.message,
			group: issue.group,
			style: issue.style === "" ? null : issue.style,
			properties: [...issue.properties.keys()],
			source: related[0]?.source ?? null,
			related,
			ruleIds: [...ruleIds],
		};
	});
}

function unboundPseudoStateDiagnostics(
	provenance: RuleProvenance[],
): StyleDiagnostic[] {
	const diagnostics: StyleDiagnostic[] = [];
	for (const rule of provenance) {
		const seen = new Set<string>();
		for (const condition of rule.conditions) {
			if (condition.state === undefined || seen.has(condition.state)) {
				continue;
			}
			seen.add(condition.state);
			const scope =
				condition.style === undefined
					? "every feature"
					: `every feature of style "${condition.style}"`;
			diagnostics.push({
				code: "unbound-pseudo-state",
				severity: "error",
				message: `Pseudo-class state ":${condition.state}" compiles to "switch (state)", but the generated style function has no "state" binding, so it throws "ReferenceError: state is not defined" for ${scope}. Mapsight writes the selection state to the feature property "state"; use [state="${condition.state}"] instead.`,
				group: condition.group,
				style: condition.style ?? null,
				properties: rule.declarations.map((d) => d.property),
				source: rule.source,
				related: [],
				ruleIds: [rule.id],
			});
		}
	}
	return diagnostics;
}

/** One-line description of a diagnostic, prefixed with its location. */
export function formatDiagnostic(diagnostic: StyleDiagnostic) {
	return `${formatSourceRange(diagnostic.source)}: ${diagnostic.severity}: ${diagnostic.message} [${diagnostic.code}]`;
}

/**
 * Parses CSS with source tracking and returns the compiled rules, their
 * tree and the serializable provenance. Used by diagnostics mode and
 * tooling; the default compile path never calls this.
 */
export function analyzeStyle(
	content: string,
	options: AnalyzeOptions = {},
): StyleAnalysis {
	const locator = createSourceLocator(content, options);
	const rules = cssToRules(content, {locator});
	const tree = rulesToTree(rules.rules, {trackRules: true});
	const ruleProvenance = rules.rules.map(toRuleProvenance);
	const diagnostics = [
		...unboundPseudoStateDiagnostics(ruleProvenance),
		...missingImageTypeDiagnostics(rules.rules, ruleProvenance),
	];

	return {
		rules,
		tree,
		provenance: {
			version: 1,
			sources: locator.usedSources(),
			styleNames: rules.__meta.styleNames,
			allowedProps: rules.__meta.styleProps,
			rules: ruleProvenance,
			plan: treeToPlan(tree),
			diagnostics,
		},
	};
}
