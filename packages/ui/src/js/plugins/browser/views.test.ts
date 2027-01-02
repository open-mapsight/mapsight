import {afterEach, describe, expect, it, vi} from "vitest";

import {VIEW_DESKTOP, VIEW_MOBILE} from "../../config/constants/app";
import {create} from "../../index";
import {viewSelector} from "../../store/selectors";
import type {PluginDefinition} from "../../types";
import createViewsPlugin from "./views";

function setWindowWidth(width: number) {
	vi.spyOn(window, "innerWidth", "get").mockReturnValue(width);
	window.dispatchEvent(new Event("resize"));
}

/** Opens an app like `<Instance>` does and returns a function that reads its view. */
function openApp(plugins: PluginDefinition[], beforeRender?: () => void) {
	const context = create(
		null,
		vi.fn(() => undefined),
		{map: {layers: {}}},
		{
			renderer: vi.fn(),
			validateConfig: false,
			plugins,
			reHydratedState: {app: {}},
		},
	);
	beforeRender?.();
	context.render!({});
	return () => viewSelector(context.store!.getState());
}

afterEach(() => {
	vi.restoreAllMocks();
});

describe("views plugin", () => {
	it("compares the first resize with the width at hydration commit", () => {
		setWindowWidth(390);
		const view = openApp(
			[["views", createViewsPlugin({resizeThrottleWait: 0})]],
			() => vi.spyOn(window, "innerWidth", "get").mockReturnValue(1280),
		);
		expect(view()).toBe(VIEW_DESKTOP);
		setWindowWidth(390);
		expect(view()).toBe(VIEW_MOBILE);
	});

	it("sets the view of each app that is created with the same plugin", () => {
		const plugins: PluginDefinition[] = [
			["views", createViewsPlugin({resizeThrottleWait: 0})],
		];
		setWindowWidth(1280);
		const views = [openApp(plugins), openApp(plugins)];
		expect(views.map((view) => view())).toEqual([
			VIEW_DESKTOP,
			VIEW_DESKTOP,
		]);

		setWindowWidth(390);
		expect(views.map((view) => view())).toEqual([VIEW_MOBILE, VIEW_MOBILE]);

		setWindowWidth(1280);
		expect(views.map((view) => view())).toEqual([
			VIEW_DESKTOP,
			VIEW_DESKTOP,
		]);
	});
});
