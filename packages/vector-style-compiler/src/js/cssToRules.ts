import postcss, {type Root, type Rule} from "postcss";

import unique from "@mapsight/lib-js/array/unique";

import mapRule from "./cssToRules/mapRule.ts";
import {VectorStyleCompileError} from "./diagnostics/errors.ts";
import type {SourceLocator} from "./diagnostics/sourceLocator.ts";

type Meta = Record<string, unknown>;

const collectMeta = <
	TMeta extends Meta,
	TMetaKey extends keyof TMeta = keyof Meta,
>(
	vals: Array<{__meta: TMeta}>,
	key: TMetaKey,
) => {
	const values = vals.map((v) => v.__meta[key]).flat();

	return unique(values);
};

function isRule(val: Root["nodes"][number]): val is Rule {
	return val.type === "rule";
}

// types: rule,
// ignored types: media, stylesheet, comment, charset, custom-media, document, font-face,
//                import, keyframes, keyframe, media, namespace, page, supports
function cssOmToRules(om: Root, locator?: SourceLocator) {
	if (!locator) {
		return om.nodes.filter(isRule).flatMap((rule) => mapRule(rule));
	}

	return om.nodes.filter(isRule).flatMap((rule) => {
		try {
			return mapRule(rule, locator);
		} catch (error) {
			throw VectorStyleCompileError.fromNode(error, locator.locate(rule));
		}
	});
}

export type Rules = ReturnType<typeof cssToRules>;

export type CssToRulesOptions = {
	/** Collects rule and declaration provenance (diagnostics mode). */
	locator?: SourceLocator;
};

export default function cssToRules(
	content: string,
	{locator}: CssToRulesOptions = {},
) {
	const om = postcss.parse(content);
	const rules = cssOmToRules(om, locator);
	return {
		rules,
		__meta: {
			styleNames: collectMeta(rules, "styleNames"),
			stateNames: collectMeta(rules, "stateNames"),
			groupNames: collectMeta(rules, "groupNames"),
			declarationNames: collectMeta(rules, "declarationNames"),
			styleProps: collectMeta(rules, "styleProps"),
			stylePropExpressions: collectMeta(rules, "stylePropExpressions"),
			volatileCalcExpressions: collectMeta(
				rules,
				"volatileCalcExpressions",
			),
		},
	};
}
