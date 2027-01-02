import {afterEach, describe, expect, it, vi} from "vitest";

import {
	VIEW_DESKTOP,
	VIEW_MAP_ONLY,
	VIEW_MOBILE,
} from "../config/constants/app";
import {create} from "../index";
import {viewSelector} from "../store/selectors";
import type {PluginInstance} from "../types";
import createDefaultPlugins from "./browser-defaults";

const destroy: Array<() => void> = [];

/** Take over a page that the server rendered for a desktop. */
function takeOverDesktopPage(url: string, width: number) {
	window.history.replaceState(null, "", url);
	vi.spyOn(window, "innerWidth", "get").mockReturnValue(width);
	const plugins = createDefaultPlugins();
	for (const [, plugin] of plugins) {
		const {destroy: destroyPlugin} = plugin as PluginInstance & {
			destroy?: () => void;
		};
		if (destroyPlugin) destroy.push(destroyPlugin);
	}
	const context = create(
		null,
		vi.fn(() => undefined),
		{map: {layers: {}}},
		{
			renderer: vi.fn(),
			validateConfig: false,
			plugins,
			reHydratedState: {app: {view: VIEW_DESKTOP}},
		},
	);
	context.render!({});
	return viewSelector(context.store!.getState());
}

afterEach(() => {
	vi.restoreAllMocks();
	for (const destroyPlugin of destroy.splice(0).reverse()) destroyPlugin();
	window.history.replaceState(null, "", "/");
});

describe("default browser plugins on a page rendered for a desktop", () => {
	it("shows a linked feature on the map in a narrow window", () => {
		expect(takeOverDesktopPage("/page?feature=x", 390)).toBe(VIEW_MAP_ONLY);
	});

	it("keeps the list without a linked feature", () => {
		expect(takeOverDesktopPage("/page", 390)).toBe(VIEW_MOBILE);
	});

	it("keeps the desktop view in a wide window", () => {
		expect(takeOverDesktopPage("/page?feature=x", 1280)).toBe(VIEW_DESKTOP);
	});
});
