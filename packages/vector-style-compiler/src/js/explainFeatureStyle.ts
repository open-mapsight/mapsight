/**
 * Explains which compiled rules and declarations produce a feature's style.
 *
 * Runtime-safe: no Node.js or compiler dependencies, so it can run in the
 * browser next to a style module compiled with `diagnostics: true`
 * (`mapsightStyleDiagnostics`) or with the result of
 * `analyzeMapsightVectorStyle()`.
 *
 * Conditions and values are evaluated with `new Function` from the same
 * expressions the generated style function uses. Use it in development
 * tooling, not under a strict Content Security Policy.
 */
import type {
	EvaluationStep,
	RuleProvenance,
	SourceRange,
	StyleDiagnostic,
	StyleProvenance,
} from "./diagnostics/types.ts";

type Props = Record<string, unknown>;

/** An OpenLayers feature or anything with the same accessors. */
export type FeatureLikeInput = {
	getProperties(): Props;
	getGeometry(): {getType(): string} | null | undefined;
};

export type PlainFeatureInput = {
	properties?: Props;
	geometryType?: string | null;
};

export type ExplainFeatureInput = FeatureLikeInput | PlainFeatureInput;

/**
 * Either the Mapsight selection state of the feature (as written to the
 * `state` feature property, e.g. `"highlight"` or `"select"`; null for
 * none) or an object with more of the style function environment.
 */
export type ExplainStateInput =
	| string
	| null
	| undefined
	| {
			/** Selection state written to `props.state`. Omit to keep the feature's own value. */
			selection?: string | null;
			/** Style function environment (`env`), including `env.style`. */
			env?: Props;
			/** Shortcut for `env.style`. */
			style?: string;
			/** Overrides the geometry type of the feature. */
			geometryType?: string | null;
	  };

export type VisualCategory =
	"fill" | "stroke" | "image" | "text" | "zIndex" | "other";

export const VISUAL_CATEGORIES: readonly VisualCategory[] = [
	"fill",
	"stroke",
	"image",
	"text",
	"zIndex",
	"other",
];

const CATEGORY_BY_ROOT: Record<string, VisualCategory> = {
	fill: "fill",
	stroke: "stroke",
	image: "image",
	circle: "image",
	icon: "image",
	regularShape: "image",
	text: "text",
	zIndex: "zIndex",
};

export type RuleReference = {
	ruleId: number;
	selector: string;
	source: SourceRange | null;
	cssValue: string;
};

export type ExplainedDeclaration = {
	/** Style group; each group becomes one OpenLayers style. */
	group: string;
	property: string;
	path: string[];
	category: VisualCategory;
	/** Compiled JavaScript expression. */
	value: string | number | null;
	cssValue: string;
	/** Value computed for this feature (undefined if it needs runtime-only helpers). */
	evaluated?: unknown;
	evaluationError?: string;
	ruleId: number;
	selector: string;
	source: SourceRange | null;
	/** Position in application order (0 = first applied). */
	order: number;
	status: "winning" | "overridden";
	/** The declaration that replaced this one. */
	overriddenBy?: RuleReference;
};

export type RuleMatch = {
	/** Cascade position among matched rules (0 = applied first). */
	order: number;
	ruleId: number;
	/** Full selector list of the rule. */
	selector: string;
	/** Alternative of the selector list that applies to the feature. */
	matchedSelector: string;
	group: string;
	/** Branch of the generated function (`"default"` = rules without `#style`). */
	branchStyle: string;
	branchState: string;
	condition: string | null;
	source: SourceRange | null;
};

export type SkippedRule = Omit<RuleMatch, "order"> & {
	reason: "condition-false" | "condition-error" | "unbound-pseudo-state";
	detail?: string;
};

export type StyleExplanation = {
	/** Style branch that runs (after the `allowedStyles` fallback). */
	style: string;
	requestedStyle: string | null;
	geometryType: string | null;
	selection: string | null;
	env: Props;
	/** Feature properties as the style function sees them (`allowedProps`, truthy only). */
	properties: Props;
	/** Feature properties the style function never sees. */
	ignoredProperties: string[];
	/** Rules that applied, in cascade (application) order. */
	matched: RuleMatch[];
	/** Rules of the reached branches that did not apply. */
	skipped: SkippedRule[];
	/** All applied declarations in application order. */
	declarations: ExplainedDeclaration[];
	winning: ExplainedDeclaration[];
	overridden: ExplainedDeclaration[];
	/** Winning declarations per visual property. */
	byCategory: Record<VisualCategory, ExplainedDeclaration[]>;
	/** Style groups in the order of the styles the style function returns. */
	groups: string[];
	warnings: StyleDiagnostic[];
	/** Error the generated style function throws for this feature, if any. */
	runtimeError: string | null;
};

const POINT_TYPES = new Set(["Point", "MultiPoint"]);

/** Same semantics as the `get` helper of generated modules. */
const get = (object: unknown, path: Array<string | number>) => {
	let current = object;
	for (const key of path) {
		if (current === null || current === undefined) {
			return undefined;
		}
		current = (current as Record<string | number, unknown>)[key];
	}
	return current;
};

/** Same semantics as the `replace` helper of generated modules. */
const replace = (search: string, replacement: string, subject: string) =>
	subject.replace(new RegExp(search, "g"), replacement);

type CompiledExpression = (
	env: Props,
	props: Props,
	geometryType: string | null,
	style: string,
	getHelper: typeof get,
	replaceHelper: typeof replace,
) => unknown;

const expressionCache = new Map<string, CompiledExpression>();

function evaluate(
	expression: string,
	scope: {
		env: Props;
		props: Props;
		geometryType: string | null;
		style: string;
	},
): {value?: unknown; error?: string} {
	try {
		let fn = expressionCache.get(expression);
		if (!fn) {
			// eslint-disable-next-line @typescript-eslint/no-implied-eval
			fn = new Function(
				"env",
				"props",
				"geometryType",
				"style",
				"get",
				"replace",
				`"use strict"; return (${expression});`,
			) as CompiledExpression;
			expressionCache.set(expression, fn);
		}
		return {
			value: fn(
				scope.env,
				scope.props,
				scope.geometryType,
				scope.style,
				get,
				replace,
			),
		};
	} catch (error) {
		return {error: error instanceof Error ? error.message : String(error)};
	}
}

function isFeatureLike(
	feature: ExplainFeatureInput,
): feature is FeatureLikeInput {
	return (
		typeof (feature as FeatureLikeInput).getProperties === "function" &&
		typeof (feature as FeatureLikeInput).getGeometry === "function"
	);
}

function isGeometry(value: unknown) {
	return (
		typeof value === "object" &&
		value !== null &&
		typeof (value as {getType?: unknown}).getType === "function"
	);
}

function readFeature(feature: ExplainFeatureInput) {
	if (isFeatureLike(feature)) {
		const properties = Object.fromEntries(
			Object.entries(feature.getProperties()).filter(
				([, value]) => !isGeometry(value),
			),
		);
		return {
			properties,
			geometryType: feature.getGeometry()?.getType() ?? null,
		};
	}
	return {
		properties: {...feature.properties},
		geometryType: feature.geometryType ?? null,
	};
}

function normalizeState(state: ExplainStateInput) {
	if (state === undefined) {
		return {};
	}
	if (state === null || typeof state === "string") {
		return {selection: state};
	}
	return state;
}

function conditionSelector(
	rule: RuleProvenance,
	step: EvaluationStep,
	scope: Parameters<typeof evaluate>[1],
) {
	const candidates = rule.conditions.filter(
		(condition) =>
			(condition.style ?? "default") === step.style &&
			(condition.state ?? "default") === step.state,
	);
	const matching = candidates.find(
		(condition) =>
			condition.expression === null ||
			Boolean(evaluate(condition.expression, scope).value),
	);
	return (matching ?? candidates[0])?.selector ?? rule.selector;
}

function relevantDiagnostics(
	compiled: StyleProvenance,
	style: string,
	geometryType: string | null,
	matchedRuleIds: Set<number>,
	reachedPseudoRuleIds: Set<number>,
) {
	return compiled.diagnostics.filter((diagnostic) => {
		if (diagnostic.code === "unbound-pseudo-state") {
			return diagnostic.ruleIds.some((id) =>
				reachedPseudoRuleIds.has(id),
			);
		}
		const styleApplies =
			diagnostic.style === null || diagnostic.style === style;
		return (
			diagnostic.ruleIds.some((id) => matchedRuleIds.has(id)) ||
			(styleApplies &&
				diagnostic.code === "missing-image-type" &&
				geometryType !== null &&
				POINT_TYPES.has(geometryType))
		);
	});
}

/**
 * Explains why a feature is drawn the way it is: which rules matched in
 * cascade order, which declaration wins per property (and which were
 * overridden), their SCSS source ranges, and the warnings that apply.
 *
 * Mirrors the generated `declarationFunction`: rules without `#style` run
 * first, then the branch of the feature's style; unconditioned rules of a
 * branch merge before its conditional rules; the last assignment wins.
 *
 * @param feature OpenLayers feature or `{properties, geometryType}`
 * @param state selection state (`"select"`, `"highlight"`, null) or `{selection, env, style}`
 * @param compiledRules `mapsightStyleDiagnostics` of a module compiled with
 *   `diagnostics: true`, or the result of `analyzeMapsightVectorStyle()`
 */
export default function explainFeatureStyle(
	feature: ExplainFeatureInput,
	state: ExplainStateInput,
	compiledRules: StyleProvenance,
): StyleExplanation {
	const read = readFeature(feature);
	const input = normalizeState(state);
	const env: Props = {...input.env};
	if (input.style !== undefined) {
		env.style = input.style;
	}
	const geometryType =
		input.geometryType !== undefined
			? input.geometryType
			: read.geometryType;

	const requestedStyle = typeof env.style === "string" ? env.style : null;
	const style =
		requestedStyle !== null &&
		compiledRules.styleNames.includes(requestedStyle)
			? requestedStyle
			: "default";

	const allProps: Props = {...read.properties};
	if (input.selection !== undefined) {
		if (input.selection === null) {
			delete allProps.state;
		} else {
			allProps.state = input.selection;
		}
	}
	const props: Props = {};
	for (const key of compiledRules.allowedProps) {
		if (allProps[key]) {
			props[key] = allProps[key];
		}
	}
	const ignoredProperties = Object.keys(allProps).filter(
		(key) => !compiledRules.allowedProps.includes(key),
	);
	const selection =
		typeof allProps.state === "string" ? allProps.state : null;

	const scope = {env, props, geometryType, style};
	const matched: RuleMatch[] = [];
	const skipped: SkippedRule[] = [];
	const declarations: ExplainedDeclaration[] = [];
	const winners = new Map<string, ExplainedDeclaration>();
	const reachedPseudoRuleIds = new Set<number>();

	for (const step of compiledRules.plan) {
		if (step.style !== "default" && step.style !== style) {
			continue;
		}
		const rule = compiledRules.rules[step.ruleId];
		if (!rule) {
			continue;
		}
		const base = {
			ruleId: rule.id,
			selector: rule.selector,
			matchedSelector: conditionSelector(rule, step, scope),
			group: rule.group,
			branchStyle: step.style,
			branchState: step.state,
			condition: step.condition,
			source: rule.source,
		};

		if (step.state !== "default") {
			reachedPseudoRuleIds.add(rule.id);
			skipped.push({
				...base,
				reason: "unbound-pseudo-state",
				detail: `:${step.state} is never matched; the generated switch (state) throws`,
			});
			continue;
		}
		if (step.condition !== null) {
			const result = evaluate(step.condition, scope);
			if (result.error !== undefined) {
				skipped.push({
					...base,
					reason: "condition-error",
					detail: result.error,
				});
				continue;
			}
			if (!result.value) {
				skipped.push({...base, reason: "condition-false"});
				continue;
			}
		}

		matched.push({...base, order: matched.length});
		for (const declaration of rule.declarations) {
			const key = `${rule.group}\0${declaration.path.join("\0")}`;
			const evaluated =
				typeof declaration.value === "string"
					? evaluate(declaration.value, scope)
					: {value: declaration.value};
			const explained: ExplainedDeclaration = {
				group: rule.group,
				property: declaration.property,
				path: declaration.path,
				category:
					CATEGORY_BY_ROOT[declaration.path[0] ?? ""] ?? "other",
				value: declaration.value,
				cssValue: declaration.cssValue,
				...(evaluated.error === undefined
					? {evaluated: evaluated.value}
					: {evaluationError: evaluated.error}),
				ruleId: rule.id,
				selector: rule.selector,
				source: declaration.source,
				order: declarations.length,
				status: "winning",
			};
			const previous = winners.get(key);
			if (previous) {
				previous.status = "overridden";
				previous.overriddenBy = {
					ruleId: rule.id,
					selector: rule.selector,
					source: declaration.source,
					cssValue: declaration.cssValue,
				};
			}
			winners.set(key, explained);
			declarations.push(explained);
		}
	}

	const winning = declarations.filter((d) => d.status === "winning");
	const byCategory = Object.fromEntries(
		VISUAL_CATEGORIES.map((category) => [
			category,
			winning.filter((d) => d.category === category),
		]),
	) as Record<VisualCategory, ExplainedDeclaration[]>;
	// Same order as the runtime creates the group objects (and so its styles).
	const groups = [...new Set(declarations.map((d) => d.group))];

	const warnings = relevantDiagnostics(
		compiledRules,
		style,
		geometryType,
		new Set(matched.map((m) => m.ruleId)),
		reachedPseudoRuleIds,
	);

	if (geometryType !== null && POINT_TYPES.has(geometryType)) {
		for (const group of groups) {
			const inGroup = winning.filter((d) => d.group === group);
			const symbolProps = inGroup.filter(
				(d) => d.category === "image" && d.path[0] !== "image",
			);
			const hasImageType = inGroup.some(
				(d) => d.path[0] === "image" && d.path[1] === "type",
			);
			const alreadyReported = warnings.some(
				(w) => w.code === "missing-image-type" && w.group === group,
			);
			if (symbolProps.length && !hasImageType && !alreadyReported) {
				warnings.push({
					code: "missing-image-type",
					severity: "warning",
					message: `No point symbol is drawn for this ${geometryType}: group "${group}" resolves ${symbolProps.map((d) => d.property).join(", ")} but no image-type applies to this feature.`,
					group,
					style: style === "default" ? null : style,
					properties: symbolProps.map((d) => d.property),
					source: symbolProps[0]?.source ?? null,
					related: [],
					ruleIds: [...new Set(symbolProps.map((d) => d.ruleId))],
				});
			}
		}
	}

	return {
		style,
		requestedStyle,
		geometryType,
		selection,
		env,
		properties: props,
		ignoredProperties,
		matched,
		skipped,
		declarations,
		winning,
		overridden: declarations.filter((d) => d.status === "overridden"),
		byCategory,
		groups,
		warnings,
		runtimeError:
			reachedPseudoRuleIds.size > 0
				? "ReferenceError: state is not defined"
				: null,
	};
}
