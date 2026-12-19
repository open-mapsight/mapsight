import {describe, expect, it} from "vitest";

import Replacer from "../src/js/helpers/Replacer.ts";

describe("Replacer", () => {
	it.each([
		["$&", "literal $& token"],
		["$'", "literal $' token"],
		["$`", "literal $` token"],
		["$1", "literal $1 token"],
		["$$", "literal $$ token"],
		["$$& $' $` $1", "combined $$& $' $` $1 tokens"],
	])(
		"inserts special replacement pattern %s literally without interpreting $ sequences",
		(_label, replacementValue) => {
			const replacer = new Replacer([["fn", () => replacementValue]]);

			const tagged = replacer.execute("prefix fn(arg) suffix");
			const restored = replacer.replace(tagged);

			expect(restored).toBe(`prefix ${replacementValue} suffix`);
		},
	);

	it("preserves literal $ sequences across nested function replacements", () => {
		const replacer = new Replacer([
			["inner", (_match, param) => `INNER(${param})`],
			[
				"outer",
				(_match, param, instance) =>
					`OUTER(${instance.replace(param)})`,
			],
		]);

		const tagged = replacer.execute("outer(inner($$100 $&))");
		expect(replacer.replace(tagged)).toBe("OUTER(INNER($$100 $&))");
	});
});
