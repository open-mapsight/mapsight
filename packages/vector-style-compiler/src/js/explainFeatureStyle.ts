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
	property: string;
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
	/**
	 * The declaration that counts instead. It can come earlier and set another
	 * property: `fill: none` also beats a later `fill-color`.
	 */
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
	reason: "condition-false" | "condition-error";
	detail?: string;
};

export type StyleExplanation = {
	/** Style branch that runs (after the `allowedStyles` fallback). */
	style: string;
	requestedStyle: string | null;
	geometryType: string | null;
	selection: string | null;
	env: Props;
	/** Feature properties as the style function sees them (those of `allowedProps` that are defined). */
	properties: Props;
	/** Feature properties the style function never sees. */
	ignoredProperties: string[];
	/** Rules that applied, in cascade (application) order. None if a check throws. */
	matched: RuleMatch[];
	/** Rules of the reached branches that did not apply. */
	skipped: SkippedRule[];
	/** All applied declarations in application order. */
	declarations: ExplainedDeclaration[];
	winning: ExplainedDeclaration[];
	overridden: ExplainedDeclaration[];
	/** Winning declarations per visual property. */
	byCategory: Record<VisualCategory, ExplainedDeclaration[]>;
	/**
	 * Style groups with declarations, in the order of the style function. Do not
	 * use the index for the returned styles: `display: none` gives no style and
	 * `geometry: vertices` gives several.
	 */
	groups: string[];
	/** Point symbols that the style sets for this feature but does not draw. */
	warnings: StyleDiagnostic[];
	/** Error the generated style function throws for this feature, if any. Then nothing is drawn. */
	runtimeError: string | null;
};

const POINT_TYPES = new Set(["Point", "MultiPoint"]);

/** Values of `geometry` that draw points along a line or an outline, such as `vertices`. */
const DERIVED_POINTS = /vert(ex|ices)|segment/i;

/** Only a generated module has these helpers, so their values are unknown here. */
const RUNTIME_HELPER_CALL = /\bmapsightRuntimeIcon(Size)?\s*\(/;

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

type Scope = {
	env: Props;
	props: Props;
	geometryType: string | null;
	style: string;
};

const expressionCache = new Map<string, CompiledExpression>();

function evaluate(
	expression: string,
	scope: Scope,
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

/** The first check that throws. It ends the style function before any rule applies. */
function findFailingCheck(steps: EvaluationStep[], scope: Scope) {
	for (const step of steps) {
		for (const check of step.checks ?? []) {
			const {error} = evaluate(check, scope);
			if (error !== undefined) {
				return {step, check, error};
			}
		}
	}
	return null;
}

/** The selector of a list that applies, or the one with the check that throws. */
function conditionSelector(
	rule: RuleProvenance,
	step: EvaluationStep,
	scope: Scope,
	failingCheck?: string,
) {
	const candidates = rule.conditions.filter(
		(condition) =>
			(condition.style ?? "default") === step.style &&
			(condition.state ?? "default") === step.state &&
			(condition.expression === null) === (step.condition === null),
	);
	const matching = candidates.find(
		(condition) =>
			condition.expression === null ||
			(failingCheck === undefined
				? Boolean(evaluate(condition.expression, scope).value)
				: condition.expression.includes(`(${failingCheck})`)),
	);
	return (matching ?? candidates[0])?.selector ?? rule.selector;
}

/**
 * Explains why a feature is drawn the way it is: which rules matched in
 * cascade order, which declaration wins per property (and which were
 * overridden), their SCSS source ranges, and the warnings that apply.
 *
 * Mirrors the generated `declarationFunction`: rules without `#style` run
 * first, then the branch of the feature's style; unconditioned rules of a
 * branch merge before its conditional rules; the last assignment wins, and
 * `fill: none` wins over every `fill-*`.
 *
 * For a geometry collection, pass the `geometryType` of one of its parts,
 * because the style function runs once for each of them.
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
		if (Object.hasOwn(allProps, key) && allProps[key] !== undefined) {
			props[key] = allProps[key];
		}
	}
	const ignoredProperties = Object.keys(allProps).filter(
		(key) => !compiledRules.allowedProps.includes(key),
	);
	const selection =
		typeof allProps.state === "string" ? allProps.state : null;

	const scope = {env, props, geometryType, style};
	const steps = compiledRules.plan.filter(
		(step) => step.style === "default" || step.style === style,
	);
	const isReached = (step: EvaluationStep) =>
		step.state === "default" || step.state === props.state;
	const failure = findFailingCheck(steps.filter(isReached), scope);

	const applied = new Map<number, Omit<RuleMatch, "order">>();
	// The generated function merges the rules of a block before it computes values.
	const blocks = new Map<number, string>();
	// Same order as the runtime creates the group objects (and so its styles).
	const groups = new Set<string>();
	const matched: RuleMatch[] = [];
	const skipped: SkippedRule[] = [];
	const declarations: ExplainedDeclaration[] = [];
	const winners = new Map<string, ExplainedDeclaration>();

	for (const step of failure ? [failure.step] : steps) {
		const rule = compiledRules.rules[step.ruleId];
		if (!rule) {
			continue;
		}
		const base = {
			ruleId: rule.id,
			selector: rule.selector,
			matchedSelector: conditionSelector(
				rule,
				step,
				scope,
				failure?.check,
			),
			group: rule.group,
			branchStyle: step.style,
			branchState: step.state,
			condition: step.condition,
			source: rule.source,
		};

		if (failure) {
			skipped.push({
				...base,
				reason: "condition-error",
				detail: failure.error,
			});
			continue;
		}
		if (!isReached(step)) {
			skipped.push({
				...base,
				reason: "condition-false",
				detail: `state is not "${step.state}"`,
			});
			continue;
		}
		if (step.condition !== null && !evaluate(step.condition, scope).value) {
			skipped.push({...base, reason: "condition-false"});
			continue;
		}

		if (rule.declarations.length > 0) {
			groups.add(rule.group);
		}
		// A list such as `#a, #a [x]` can apply a rule twice. The last turn decides.
		applied.delete(rule.id);
		applied.set(rule.id, base);
		blocks.set(
			rule.id,
			step.condition === null
				? `${step.style}\0${step.state}`
				: String(rule.id),
		);
	}

	const keyOf = (group: string, path: string[]) =>
		[group, ...path].join("\0");
	const override = (
		declaration: ExplainedDeclaration,
		{ruleId, selector, source, property, cssValue}: ExplainedDeclaration,
	) => {
		declaration.status = "overridden";
		declaration.overriddenBy = {
			ruleId,
			selector,
			source,
			property,
			cssValue,
		};
	};

	for (const match of applied.values()) {
		const rule = compiledRules.rules[match.ruleId]!;
		matched.push({...match, order: matched.length});
		for (const declaration of rule.declarations) {
			const {path} = declaration;
			const evaluated =
				typeof declaration.value === "string"
					? evaluate(declaration.value, scope)
					: {value: declaration.value};
			const explained: ExplainedDeclaration = {
				group: rule.group,
				property: declaration.property,
				path,
				category: CATEGORY_BY_ROOT[path[0] ?? ""] ?? "other",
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
			declarations.push(explained);

			// `fill: none` beats all `fill-*`, no matter which comes first.
			const parent = path
				.map((_, length) =>
					winners.get(keyOf(rule.group, path.slice(0, length))),
				)
				.find((winner) => winner !== undefined);
			if (parent) {
				override(explained, parent);
				continue;
			}
			const key = keyOf(rule.group, path);
			for (const [otherKey, previous] of winners) {
				if (otherKey === key || otherKey.startsWith(`${key}\0`)) {
					override(previous, explained);
					winners.delete(otherKey);
				}
			}
			winners.set(key, explained);
		}
	}

	const winning = declarations.filter((d) => d.status === "winning");
	const byCategory = Object.fromEntries(
		VISUAL_CATEGORIES.map((category) => [
			category,
			winning.filter((d) => d.category === category),
		]),
	) as Record<VisualCategory, ExplainedDeclaration[]>;

	const warnings: StyleDiagnostic[] = [];
	for (const group of groups) {
		const inGroup = winning.filter((d) => d.group === group);
		const value = (property: string) =>
			inGroup.find((d) => d.property === property)?.evaluated;
		const drawsPoints =
			POINT_TYPES.has(geometryType ?? "") ||
			DERIVED_POINTS.test(String(value("geometry")));
		// Without `circle: none` and the like, which ask for no symbol.
		const symbolProps = inGroup.filter(
			(d) =>
				d.category === "image" &&
				d.path[0] !== "image" &&
				d.path.length > 1,
		);
		if (
			!drawsPoints ||
			symbolProps.length === 0 ||
			value("display") === "none" ||
			inGroup.some((d) => d.property === "image-type")
		) {
			continue;
		}

		// A warning about the whole style also says how to repair it.
		const ofStyle = compiledRules.diagnostics.filter(
			(diagnostic) =>
				diagnostic.code === "missing-image-type" &&
				diagnostic.group === group &&
				diagnostic.ruleIds.some((ruleId) => applied.has(ruleId)),
		);
		if (ofStyle.length > 0) {
			warnings.push(...ofStyle);
			continue;
		}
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

	const failingValue = declarations.find(
		({evaluationError, value, ruleId, overriddenBy}) =>
			evaluationError !== undefined &&
			!RUNTIME_HELPER_CALL.test(String(value)) &&
			// A value that another one of its block replaces is never computed.
			(!overriddenBy ||
				blocks.get(overriddenBy.ruleId) !== blocks.get(ruleId)),
	);

	return {
		style,
		requestedStyle,
		geometryType,
		selection,
		env,
		properties: props,
		ignoredProperties,
		matched,
		skipped: skipped.filter((rule) => !applied.has(rule.ruleId)),
		declarations,
		winning,
		overridden: declarations.filter((d) => d.status === "overridden"),
		byCategory,
		groups: [...groups],
		warnings,
		runtimeError: failure?.error ?? failingValue?.evaluationError ?? null,
	};
}
