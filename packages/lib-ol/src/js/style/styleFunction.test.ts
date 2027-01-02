import {describe, expect, it} from "vitest";

import {createPropsFilter} from "./styleFunction.ts";

describe("createPropsFilter", () => {
	it("preserves falsy own properties (0, false, empty string, null)", () => {
		const filter = createPropsFilter([
			"count",
			"enabled",
			"label",
			"nullable",
			"truthy",
		]);

		expect(
			filter({
				count: 0,
				enabled: false,
				label: "",
				nullable: null,
				truthy: "ok",
				ignored: "nope",
			}),
		).toEqual({
			count: 0,
			enabled: false,
			label: "",
			nullable: null,
			truthy: "ok",
		});
	});

	it("omits undefined, missing, and inherited prototype properties", () => {
		const filter = createPropsFilter([
			"defined",
			"explicitUndefined",
			"missing",
			"toString",
		]);

		const filtered = filter({
			defined: 0,
			explicitUndefined: undefined,
		});

		expect(filtered).toEqual({defined: 0});
		expect("explicitUndefined" in filtered).toBe(false);
		expect("missing" in filtered).toBe(false);
		expect(Object.prototype.hasOwnProperty.call(filtered, "toString")).toBe(
			false,
		);
	});

	it("returns props unmodified when allowedProps is false", () => {
		const filter = createPropsFilter(false);
		const props = {count: 0, enabled: false, label: ""};

		expect(filter(props)).toBe(props);
	});
});
