import {existsSync, readFileSync} from "node:fs";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";

import Feature from "ol/Feature.js";
import Point from "ol/geom/Point.js";

import {describe, expect, it} from "vitest";

const distDir = resolve(import.meta.dirname, "../../dist");

describe("@mapsight/traffic-style default export", () => {
	it("exposes . and ./default with runtime and type files in dist/package.json", () => {
		const distPkg = JSON.parse(
			readFileSync(resolve(distDir, "package.json"), "utf8"),
		) as {
			exports: Record<string, {types?: string; default?: string}>;
		};

		for (const key of [".", "./default"]) {
			expect(distPkg.exports[key]).toEqual({
				types: "./default.d.ts",
				default: "./default.js",
			});
		}
		expect(existsSync(resolve(distDir, "default.js"))).toBe(true);
		expect(existsSync(resolve(distDir, "default.d.ts"))).toBe(true);
	});

	it("builds a loadable precompiled default style function", async () => {
		const mod = (await import(
			pathToFileURL(resolve(distDir, "default.js")).href
		)) as {
			default: (
				env: Record<string, unknown>,
				feature: Feature,
			) => unknown;
		};
		expect(typeof mod.default).toBe("function");
		const styles = mod.default(
			{style: "features"},
			new Feature(new Point([0, 0])),
		);
		expect(Array.isArray(styles)).toBe(true);
	});

	it("only names sprite files that the package contains", () => {
		const css = readFileSync(resolve(distDir, "default.css"), "utf8");
		const sprites = new Set(css.match(/[^"/]*sprite[^"/]*\.png/g));
		expect(sprites.size).toBeGreaterThan(0);
		for (const sprite of sprites) {
			expect(existsSync(resolve(distDir, "img", sprite)), sprite).toBe(
				true,
			);
		}
	});
});
