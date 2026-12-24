import {type ElementType, Fragment, type ReactNode, useRef} from "react";
import {Provider} from "react-redux";

import {configureStore} from "@reduxjs/toolkit";
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import {afterEach, beforeEach, expect, it, vi} from "vitest";

import {setDocumentLanguage} from "../../helpers/i18n";
import useInertOutside from "../../hooks/useInertOutside";
import OverlayFocusContainment from "../overlay-focus-containment";

vi.mock("ol/proj", () => ({
	toLonLat: (coordinate: number[]) => coordinate,
}));

let mapTarget: HTMLElement;

/** Like the full map view, it keeps the focus and the rest of the page away. */
function FullMapView({children}: {children: ReactNode}) {
	const ref = useRef<HTMLDivElement | null>(null);
	useInertOutside(ref, true);
	return (
		<OverlayFocusContainment active containerRef={ref}>
			<div
				ref={(element) => {
					ref.current = element;
					element?.append(mapTarget);
				}}
			>
				{children}
			</div>
		</OverlayFocusContainment>
	);
}

/** The context menu as on a fresh page, before its menu is loaded. */
async function renderMap(View: ElementType = Fragment) {
	vi.resetModules();
	const {default: MapPointContextMenu} =
		await import("./map-point-context-menu");
	const store = configureStore({
		reducer: {app: (state: object = {}) => state},
		middleware: (getDefaultMiddleware) =>
			getDefaultMiddleware({thunk: {extraArgument: {}}}),
	});
	Object.assign(store, {
		getController: () => ({
			getMap: () => ({
				getTargetElement: () => mapTarget,
				getEventCoordinate: () => [10, 52],
				getPixelFromCoordinate: () => [100, 120],
				getView: () => ({getCenter: () => [11, 53]}),
			}),
		}),
	});
	const dispatch = vi.spyOn(store, "dispatch");
	render(
		<Provider store={store}>
			<View>
				<MapPointContextMenu />
			</View>
		</Provider>,
	);
	return {dispatch};
}

/** Holds the code of the menu back until `arrive` is called. */
function holdMenu() {
	const {promise, resolve} = Promise.withResolvers<void>();
	vi.doMock("./map-point-menu", async (importOriginal) => {
		await promise;
		return importOriginal();
	});
	return () =>
		act(async () => {
			resolve();
			// longer than the import takes
			await vi.dynamicImportSettled();
		});
}

const anchorStyle = () =>
	document.querySelector<HTMLElement>(".ms3-map-point-menu__anchor")?.style;

beforeEach(() => {
	mapTarget = document.createElement("div");
	mapTarget.tabIndex = 0;
	document.body.append(mapTarget);
});

afterEach(() => {
	cleanup();
	mapTarget.remove();
	setDocumentLanguage("de");
	vi.doUnmock("./map-point-menu");
	vi.restoreAllMocks();
});

it("marks the point at once and opens the menu there when it has arrived", async () => {
	const arrive = holdMenu();
	const {dispatch} = await renderMap();
	mapTarget.focus();

	// `false`: the browser does not show its own menu
	expect(fireEvent.contextMenu(mapTarget, {clientX: 40, clientY: 50})).toBe(
		false,
	);
	expect(dispatch).toHaveBeenCalled();
	expect(screen.queryByRole("menu")).toBeNull();
	// as the info panel of the marked point does
	const infoPanel = document.createElement("div");
	infoPanel.tabIndex = -1;
	mapTarget.after(infoPanel);
	infoPanel.focus();

	await arrive();
	const menu = screen.getByRole("menu");
	expect(anchorStyle()).toMatchObject({left: "56px", top: "62px"});
	await waitFor(() =>
		expect(menu.contains(document.activeElement)).toBe(true),
	);

	fireEvent.keyDown(document.activeElement!, {key: "Escape"});
	await waitFor(() => expect(document.activeElement).toBe(mapTarget));
	expect(screen.queryByRole("menu")).toBeNull();
	infoPanel.remove();
});

it("can be used in the full map view", async () => {
	await renderMap(FullMapView);
	mapTarget.focus();
	fireEvent.contextMenu(mapTarget, {clientX: 40, clientY: 50});

	await act(() => vi.dynamicImportSettled());
	// the full map view reacts to new elements of the page
	const settle = () =>
		act(() => new Promise((resolve) => setTimeout(resolve)));
	await settle();
	const menu = screen.getByRole("menu");
	expect(menu.closest("[inert]")).toBeNull();
	expect(menu.contains(document.activeElement)).toBe(true);

	for (const name of ["Von hier…", "Nach hier…"]) {
		fireEvent.click(screen.getByRole("menuitem", {name}));
		await settle();
		const submenu = screen.getByRole("menu", {name});
		expect(submenu.closest("[inert]")).toBeNull();
		expect(menu.closest("[inert]")).toBeNull();
	}
});

it("opens for the first keyboard request and for the first long press", async () => {
	let arrive = holdMenu();
	await renderMap();
	mapTarget.focus();
	fireEvent.keyDown(mapTarget, {key: "Shift", shiftKey: true});
	fireEvent.keyDown(mapTarget, {key: "F10", shiftKey: true});
	// a screen reader user silences the speech
	fireEvent.keyDown(mapTarget, {key: "Control"});
	await arrive();
	expect(screen.getByRole("menu")).toBeTruthy();
	expect(anchorStyle()).toMatchObject({left: "116px", top: "132px"});

	cleanup();
	arrive = holdMenu();
	await renderMap();
	vi.useFakeTimers();
	fireEvent.pointerDown(mapTarget, {
		pointerType: "touch",
		clientX: 10,
		clientY: 20,
	});
	act(() => {
		vi.advanceTimersByTime(500);
	});
	vi.useRealTimers();
	fireEvent.pointerUp(mapTarget, {pointerType: "touch"});
	await arrive();
	expect(screen.getByRole("menu")).toBeTruthy();
	expect(anchorStyle()).toMatchObject({left: "26px", top: "32px"});
});

it.each([
	["clicks", () => fireEvent.pointerDown(document.body)],
	["zooms", () => fireEvent.wheel(mapTarget)],
	["presses a key", () => fireEvent.keyDown(mapTarget, {key: "Escape"})],
])(
	"does not open late when the visitor %s in the meantime",
	async (_name, goOn) => {
		const arrive = holdMenu();
		await renderMap();
		fireEvent.contextMenu(mapTarget, {clientX: 40, clientY: 50});
		goOn();
		await arrive();
		expect(screen.queryByRole("menu")).toBeNull();

		fireEvent.contextMenu(mapTarget, {clientX: 40, clientY: 50});
		expect(screen.getByRole("menu")).toBeTruthy();
	},
);

it("only cancels the menu with Escape and returns the focus to the map", async () => {
	const arrive = holdMenu();
	await renderMap();
	mapTarget.focus();
	fireEvent.keyDown(mapTarget, {key: "F10", shiftKey: true});
	// as the info panel of the marked point does
	const infoPanel = document.createElement("div");
	infoPanel.tabIndex = -1;
	document.body.append(infoPanel);
	infoPanel.focus();

	const onKeyDown = vi.fn();
	document.addEventListener("keydown", onKeyDown);
	fireEvent.keyDown(infoPanel, {key: "Escape"});
	document.removeEventListener("keydown", onKeyDown);
	infoPanel.remove();
	// the full map view would close, too
	expect(onKeyDown).not.toHaveBeenCalled();
	expect(document.activeElement).toBe(mapTarget);

	await arrive();
	expect(screen.queryByRole("menu")).toBeNull();
});

it("does not open late when the finger of the long press drags the map", async () => {
	const longPress = () => {
		vi.useFakeTimers();
		const finger = {pointerType: "touch", clientX: 10, buttons: 1};
		fireEvent.pointerDown(mapTarget, {...finger, clientY: 20});
		act(() => {
			vi.advanceTimersByTime(500);
		});
		vi.useRealTimers();
		return (clientY: number) =>
			fireEvent.pointerMove(mapTarget, {...finger, clientY});
	};

	let arrive = holdMenu();
	await renderMap();
	longPress()(60);
	await arrive();
	expect(screen.queryByRole("menu")).toBeNull();

	// a finger is never quite still
	cleanup();
	arrive = holdMenu();
	await renderMap();
	longPress()(22);
	await arrive();
	expect(screen.getByRole("menu")).toBeTruthy();
});

it("leaves the next requests to the browser until the menu can be loaded", async () => {
	const log = vi.spyOn(console, "error").mockImplementation(() => {});
	vi.doMock("./map-point-menu", () => {
		throw new TypeError("Failed to fetch");
	});
	await renderMap();
	mapTarget.focus();

	fireEvent.contextMenu(mapTarget, {clientX: 40, clientY: 50});
	await waitFor(() => expect(log).toHaveBeenCalledOnce());

	expect(fireEvent.contextMenu(mapTarget, {clientX: 40, clientY: 50})).toBe(
		true,
	);
	expect(fireEvent.keyDown(mapTarget, {key: "F10", shiftKey: true})).toBe(
		true,
	);
	await act(() => vi.dynamicImportSettled());
	expect(screen.queryByRole("menu")).toBeNull();
	expect(log).toHaveBeenCalledOnce();

	// the connection is back
	vi.doUnmock("./map-point-menu");
	fireEvent.contextMenu(mapTarget, {clientX: 40, clientY: 50});
	await act(() => vi.dynamicImportSettled());
	expect(fireEvent.contextMenu(mapTarget, {clientX: 40, clientY: 50})).toBe(
		false,
	);
	expect(screen.getByRole("menu")).toBeTruthy();
});
