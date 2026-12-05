import type {ProgramAnnotations} from "../treeToProgram.ts";
import type {
	DeclarationProvenance,
	SourceRange,
	StyleProvenance,
} from "./types.ts";

const location = (range: SourceRange | null) =>
	range
		? `${range.source}:${range.start.line}:${range.start.column}`
		: "<no source>";

/**
 * Source comments for the generated declaration program: which rule each
 * branch comes from and which declaration each assignment comes from.
 */
export function createProgramAnnotations(
	provenance: StyleProvenance,
): ProgramAnnotations {
	const describeRule = (ruleId: number) => {
		const rule = provenance.rules[ruleId];
		return rule
			? `rule #${ruleId} ${rule.selector} (${location(rule.source)})`
			: `rule #${ruleId}`;
	};

	// ruleId -> "group\0path" -> declaration (last one wins, like the compiler's merge)
	const declarationsByRule = provenance.rules.map((rule) => {
		const map = new Map<string, DeclarationProvenance>();
		for (const declaration of rule.declarations) {
			map.set(
				`${rule.group}\0${declaration.path.join("\0")}`,
				declaration,
			);
		}
		return map;
	});

	return {
		block: (ruleIds) =>
			ruleIds.length === 1
				? describeRule(ruleIds[0]!)
				: `merged ${ruleIds.map(describeRule).join(" + ")}`,
		condition: describeRule,
		declaration: (ruleIds, path) => {
			const key = path.join("\0");
			for (let i = ruleIds.length - 1; i >= 0; i--) {
				const ruleId = ruleIds[i]!;
				const declaration = declarationsByRule[ruleId]?.get(key);
				if (declaration) {
					return `${declaration.property}: ${declaration.cssValue} <- ${location(declaration.source)} (rule #${ruleId})`;
				}
			}
			return undefined;
		},
	};
}

/**
 * Serializes provenance as a JavaScript object literal with one array item
 * per line, so the generated module stays reviewable and diffable.
 */
export function serializeProvenance(provenance: StyleProvenance) {
	const lines = Object.entries(provenance).map(([key, value]) => {
		if (Array.isArray(value) && value.some((v) => typeof v === "object")) {
			const items = value.map((item) => `\t\t${JSON.stringify(item)}`);
			return `\t${JSON.stringify(key)}: [\n${items.join(",\n")}\n\t]`;
		}
		return `\t${JSON.stringify(key)}: ${JSON.stringify(value)}`;
	});
	return `{\n${lines.join(",\n")}\n}`;
}
