import {a11yRules} from "./a11y.ts";
import {cspRules} from "./csp.ts";
import {embedRules} from "./embed.ts";
import type {Rule} from "./types.ts";

export const RULES: readonly Rule[] = [
	...embedRules,
	...cspRules,
	...a11yRules,
];
