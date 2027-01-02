import {execFileSync} from "node:child_process";

import {expect, it} from "vitest";

it("leaves calendars, dialogs and the context menu out of the first load", () => {
	const modules = execFileSync(
		process.execPath,
		["./helpers/initialModules.ts", "../embed/browser.ts"],
		{cwd: import.meta.dirname, encoding: "utf8"},
	).split("\n");
	const initial = (path: string) =>
		modules.filter((module) => module.includes(path));

	// what shows them is there
	expect(initial("/components/time-filter.tsx")).toHaveLength(1);
	expect(initial("/components/modal.tsx")).toHaveLength(1);
	expect(initial("/map-overlay/map-point-context-menu.tsx")).toHaveLength(1);

	expect(initial("/node_modules/flatpickr/")).toEqual([]);
	expect(initial("/node_modules/react-modal/")).toEqual([]);
	expect(initial("/map-overlay/map-point-menu.tsx")).toEqual([]);
	expect(
		initial("/node_modules/react-aria-components/").filter((module) =>
			/\/Menu\.\w+$/.test(module),
		),
	).toEqual([]);
}, 30_000);
