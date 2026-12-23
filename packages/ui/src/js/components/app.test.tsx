import {renderToString} from "react-dom/server";

import {expect, it} from "vitest";

import {create} from "../index";
import type {MapsightUiRendererProps, MapsightUiView} from "../types";
import App from "./app";
import AppContext from "./helping/app-context";

function renderApp(view: MapsightUiView) {
	const context = create(
		null,
		() => undefined,
		{map: {layers: {}}},
		{
			validateConfig: false,
			uiState: {
				view,
				map: {show: false},
				list: {show: true},
				timeFilter: {show: true},
			},
			renderer: (_container, props) => props,
		},
	);
	const props = context.render?.({}) as MapsightUiRendererProps;
	const host = document.createElement("div");
	host.innerHTML = renderToString(
		<AppContext {...props}>
			<App />
		</AppContext>,
	);
	return [...host.querySelector(".ms3-additional-container")!.children].map(
		(child) =>
			child.querySelector(".ms3-timefilter") ? "time filter" : "list",
	);
}

it.each([
	["mobile", ["time filter", "list"]],
	["desktop", ["list", "time filter"]],
] as const)("orders list and time filter for the %s view", (view, order) => {
	expect(renderApp(view)).toEqual(order);
});
