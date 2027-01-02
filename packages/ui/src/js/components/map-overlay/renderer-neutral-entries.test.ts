import {execFileSync} from "node:child_process";

import {describe, expect, it} from "vitest";

describe("standalone renderer-neutral UI entries", () => {
	it("bundle legend, mini-legend, info-overlay, zoom, logo, and layer-switcher entries without OpenLayers imports", () => {
		const imports = execFileSync(
			process.execPath,
			[
				"../../__tests__/helpers/openLayersImports.ts",
				"./legend.tsx",
				"./mini-legend.tsx",
				"./info-overlay-right.tsx",
				"./zoom-buttons.tsx",
				"./logo.tsx",
				"../layer-switcher/LayerSwitcherContainer.tsx",
			],
			{cwd: import.meta.dirname, encoding: "utf8"},
		);
		expect(imports).toBe("");
	});
});
