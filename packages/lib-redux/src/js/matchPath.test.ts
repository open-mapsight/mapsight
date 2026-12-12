import {describe, expect, it} from "vitest";

import matchPath from "./matchPath";

describe("matchPath", () => {
	it("returns named params when the path matches", () => {
		expect(matchPath(["map", "layers", "base"], "map/layers/:id")).toEqual({
			id: "base",
		});
	});

	it("returns an empty object for a static match", () => {
		expect(matchPath(["map", "view"], "map/view")).toEqual({});
	});

	it("returns false when a static segment differs", () => {
		expect(matchPath(["map", "view"], "map/layers")).toBe(false);
	});

	it("returns false when the lengths differ", () => {
		expect(matchPath(["map"], "map/:id")).toBe(false);
		expect(matchPath(["map", "layers", "x"], "map/:id")).toBe(false);
	});
});
