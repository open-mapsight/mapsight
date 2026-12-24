import {renderToString} from "react-dom/server";

import {act, render} from "@testing-library/react";
import {expect, it} from "vitest";

import {create} from "../index";
import {setView} from "../store/actions";
import type {MapsightUiRendererProps, MapsightUiView} from "../types";
import App from "./app";
import AppContext from "./helping/app-context";

function createProps(view: MapsightUiView) {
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
	return context.render?.({}) as MapsightUiRendererProps;
}

it.each([
	["mobile", ["time filter", "list"]],
	["desktop", ["list", "time filter"]],
] as const)("orders filters in %s", (view, order) => {
	const props = createProps(view);
	const host = document.createElement("div");
	host.innerHTML = renderToString(
		<AppContext {...props}>
			<App />
		</AppContext>,
	);
	const additional = host.querySelector(".ms3-additional-container")!;
	expect(
		additional.classList.contains("ms3-additional-container--stacked"),
	).toBe(view === "mobile");
	expect(
		[...additional.children].map((child) =>
			child.querySelector(".ms3-timefilter") ? "time filter" : "list",
		),
	).toEqual(order);
});

it("preserves the mounted time filter when the viewport changes", () => {
	const props = createProps("mobile");
	const {container, unmount} = render(
		<AppContext {...props}>
			<App />
		</AppContext>,
	);
	const input = container.querySelector(".ms3-timefilter input");
	expect(input).not.toBeNull();
	act(() => {
		props.store.dispatch(setView("desktop"));
	});
	expect(
		container.querySelector(".ms3-additional-container--stacked"),
	).toBeNull();
	expect(container.querySelector(".ms3-timefilter input")).toBe(input);
	unmount();
});
