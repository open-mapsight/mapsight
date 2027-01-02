import type {ComponentType, ReactNode} from "react";
import {type Root, hydrateRoot} from "react-dom/client";
import {renderToString} from "react-dom/server";

import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	within,
} from "@testing-library/react";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import type {ComponentProps, MapsightUiComponents} from "../helpers/components";
import {setDocumentLanguage} from "../helpers/i18n";
import useAppView from "../hooks/useAppView";
import {create} from "../index";
import createNoScrollPlugin from "../plugins/browser/no-scroll";
import {setView} from "../store/actions";
import type {
	MapsightUiRendererProps,
	PluginDefinition,
	UiState,
} from "../types";
import App from "./app";
import AppContext from "./helping/app-context";

function createApp(
	components: MapsightUiComponents,
	uiState: UiState = {},
	layers = {},
	plugins?: PluginDefinition[],
) {
	const context = create(
		null,
		() => undefined,
		{map: {layers}},
		{
			validateConfig: false,
			plugins,
			components,
			uiState: {
				view: "desktop",
				map: {show: true},
				list: {show: true},
				...uiState,
			},
			renderer: (_container, props) => props,
		},
	);
	const props = context.render?.({}) as MapsightUiRendererProps;
	const app = (
		<AppContext {...props}>
			<App />
		</AppContext>
	);
	return {app, store: props.store};
}

function renderApp(...options: Parameters<typeof createApp>) {
	const {app, store} = createApp(...options);
	return {store, ...render(app)};
}

const getMap = () => screen.getByRole("region", {name: "Interactive map"});

beforeEach(() => {
	setDocumentLanguage("en");
});

afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
	setDocumentLanguage("de");
});

describe("header and footer of the host", () => {
	const components: MapsightUiComponents = {
		AppHeader: () => <button type="button">Menu</button>,
		AppFooter: () => <a href="#imprint">Imprint</a>,
	};

	it.each(["desktop", "mobile", "fullscreen", "mapOnly"] as const)(
		"are the first and the last stop in the %s view",
		(view) => {
			const {container} = renderApp(components, {view});
			const stops = container.querySelectorAll(
				"a[href], button, input, select, [tabindex='0']",
			);
			expect(stops[0]?.textContent).toBe("Menu");
			expect(stops[stops.length - 1]?.textContent).toBe("Imprint");
		},
	);

	it.each(["fullscreen", "mapOnly"] as const)(
		"belong to the dialog of the %s view",
		(view) => {
			renderApp(components, {view});
			const dialog = within(screen.getByRole("dialog"));
			for (const control of [
				dialog.getByRole("button", {name: "Menu"}),
				dialog.getByRole("link", {name: "Imprint"}),
			]) {
				expect(control.closest("[inert]")).toBeNull();
			}
		},
	);

	it("keeps the replacement app locked while its header and footer can scroll", async () => {
		const plugins: PluginDefinition[] = [
			["noScroll", createNoScrollPlugin()],
		];
		const open = () =>
			renderApp(components, {view: "fullscreen"}, {}, plugins);
		const locked = () =>
			document.documentElement.classList.contains("ms3--map-no-scroll");
		const touchMove = (target: HTMLElement) =>
			fireEvent.touchMove(target, {cancelable: true});

		const first = open();
		expect(locked()).toBe(true);
		first.unmount();
		const replacement = open();
		await Promise.resolve();

		expect(locked()).toBe(true);
		expect(touchMove(document.body)).toBe(false);
		expect(touchMove(screen.getByRole("button", {name: "Menu"}))).toBe(
			true,
		);
		expect(touchMove(screen.getByRole("link", {name: "Imprint"}))).toBe(
			true,
		);

		replacement.unmount();
		await Promise.resolve();
		expect(locked()).toBe(false);
		expect(touchMove(document.body)).toBe(true);
	});

	it("can switch the view and keep the focus", () => {
		function ViewButton() {
			const {isOverlay, toggleView} = useAppView();
			return (
				<button type="button" onClick={toggleView}>
					{isOverlay ? "Close the map" : "Open the map"}
				</button>
			);
		}
		renderApp({AppHeader: ViewButton});
		const button = screen.getByRole("button", {name: "Open the map"});
		button.focus();

		fireEvent.click(button);
		expect(screen.getByRole("dialog").contains(button)).toBe(true);
		expect(button.textContent).toBe("Close the map");
		expect(document.activeElement).toBe(button);

		fireEvent.click(button);
		expect(screen.queryByRole("dialog")).toBeNull();
		expect(document.activeElement).toBe(button);
	});

	it.each(["AppHeader", "AppFooter"] as const)(
		"leave the rest of the window to the map, also if there is only %s",
		(slot) => {
			const {container} = renderApp(
				{[slot]: components[slot]},
				{view: "fullscreen"},
			);
			expect(
				container.querySelector(".ms3-wrapper--with-regions"),
			).not.toBeNull();
		},
	);

	it("change nothing for hosts without them", () => {
		const {container} = renderApp({}, {view: "fullscreen"});
		expect(
			container.querySelector(
				".ms3-wrapper--with-regions, .ms3-app-header, .ms3-app-footer",
			),
		).toBeNull();
	});
});

describe("columns of the host beside the list", () => {
	const components: MapsightUiComponents = {
		SidebarLeft: ({children}) => (
			<section aria-label="Before the list">{children}</section>
		),
		SidebarRight: ({children}) => (
			<section aria-label="After the list">{children}</section>
		),
	};
	const isBefore = (first: Element, second: Element) =>
		Boolean(
			first.compareDocumentPosition(second) &
			Node.DOCUMENT_POSITION_FOLLOWING,
		);

	it("get the built-in filters as children", () => {
		renderApp(components, {
			tagSwitcher: {show: true},
			timeFilter: {show: true},
		});
		const list = document.querySelector(".ms3-list")!;
		const left = screen.getByRole("region", {name: "Before the list"});
		const right = screen.getByRole("region", {name: "After the list"});
		expect(isBefore(left, list)).toBe(true);
		expect(isBefore(list, right)).toBe(true);
		expect(left.childElementCount).toBeGreaterThan(0);
		expect(right.querySelector("input")).not.toBeNull();
	});

	it("are there without built-in filters, but not while the map covers the page", () => {
		const {store} = renderApp(
			components,
			{layerSwitcher: {show: {internal: true, external: false}}},
			{
				huts: {
					type: "VectorLayer",
					metaData: {
						title: "Huts",
						visibleInExternalLayerSwitcher: true,
					},
				},
			},
		);
		expect(
			screen.getByRole("region", {name: "Before the list"}).textContent,
		).toBe("");
		act(() => {
			store.dispatch(setView("fullscreen"));
		});
		expect(
			screen.queryByRole("region", {name: "Before the list"}),
		).toBeNull();
	});
});

describe("slots on the map", () => {
	it("keep the built-in controls that they render", () => {
		renderApp({
			MapOverlayBottomRight: ({fallback}) => (
				<>
					{fallback}
					<button type="button">Print</button>
				</>
			),
		});
		screen.getByRole("button", {name: "Print"});
		screen.getByRole("button", {name: "zoom in"});
	});

	it("replace the built-in controls otherwise", () => {
		renderApp({
			MapOverlayBottomRight: () => <button type="button">Print</button>,
		});
		screen.getByRole("button", {name: "Print"});
		expect(screen.queryByRole("button", {name: "zoom in"})).toBeNull();
	});
});

describe("an error in a slot", () => {
	const createBroken = () =>
		vi.fn<ComponentType>(() => {
			throw new Error("host bug");
		});

	it.each([
		"AppHeader",
		"AppFooter",
		"AppWrapperStart",
		"SidebarLeft",
		"SidebarRight",
		"AdditionalContainerContent",
		"MainPanelContainer",
		"MapWrapper",
		"MapPointContextMenu",
		"MapOverlayStart",
		"MapOverlayTopLeft",
	] satisfies Array<keyof ComponentProps | keyof MapsightUiComponents>)(
		"leaves the map alone: %s",
		(slot) => {
			vi.spyOn(console, "error").mockImplementation(() => {});
			const Broken = createBroken();
			renderApp({[slot]: Broken});
			expect(Broken).toHaveBeenCalled();
			getMap();
		},
	);

	it("leaves the list alone in the panel of the fullscreen view", () => {
		vi.spyOn(console, "error").mockImplementation(() => {});
		const {container} = renderApp(
			{MainPanelContainer: createBroken()},
			{view: "fullscreen"},
		);
		expect(container.querySelector(".ms3-list")).not.toBeNull();
	});
});

it("hydrates the slots of the host from server markup", () => {
	const Region = ({name, children}: {name: string; children?: ReactNode}) => (
		<section className="host" aria-label={name}>
			{name}
			{children}
		</section>
	);
	const components: MapsightUiComponents = {
		AppHeader: () => <Region name="Header" />,
		AppFooter: () => <Region name="Footer" />,
		SidebarLeft: ({children}) => <Region name="Left">{children}</Region>,
		SidebarRight: ({children}) => <Region name="Right">{children}</Region>,
		MapOverlayTopRight: ({fallback}) => (
			<Region name="Tools">{fallback}</Region>
		),
	};
	const container = document.createElement("div");
	container.innerHTML = renderToString(createApp(components).app);
	document.body.append(container);
	const names = () =>
		[...container.querySelectorAll(".host")].map((region) =>
			region.getAttribute("aria-label"),
		);
	const expected = ["Header", "Tools", "Left", "Right", "Footer"];
	expect(names()).toEqual(expected);

	const errors = vi.fn();
	let root!: Root;
	act(() => {
		root = hydrateRoot(container, createApp(components).app, {
			onRecoverableError: errors,
		});
	});
	expect(errors).not.toHaveBeenCalled();
	expect(names()).toEqual(expected);

	act(() => root.unmount());
	container.remove();
});
