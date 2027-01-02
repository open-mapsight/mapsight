import type {ReactNode} from "react";
import {StrictMode, useEffect, useRef, useState} from "react";
import {OverlayProvider} from "react-aria";
import {Provider, useSelector} from "react-redux";

import {configureStore} from "@reduxjs/toolkit";
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import type {View} from "../../config/constants/app";
import {
	VIEW_DESKTOP,
	VIEW_FULLSCREEN,
	VIEW_MAP_ONLY,
	VIEW_MOBILE,
} from "../../config/constants/app";
import {announceStatus} from "../../helpers/announce-status";
import {setDocumentLanguage} from "../../helpers/i18n";
import {configureReactModalAppElement} from "../../react-modal-app-element";
import {SET_VIEW} from "../../store/actions";
import BottomSheet from "../bottom-sheet/BottomSheet";
import FilterToggleControl from "../filter-toggle-control/FilterToggleControl";
import Modal from "../modal";
import AppWrapper from "./wrapper";

vi.mock("../../helpers/announce-status", () => ({
	announceStatus: vi.fn(),
}));

type AppSlice = {
	view: View;
	embeddedMap?: boolean;
	map?: {show?: boolean};
};

function createStore(view: View) {
	return configureStore({
		reducer: {
			app: (state: AppSlice = {view, map: {show: true}}, action) => {
				if (action.type === SET_VIEW) {
					return {
						...state,
						view: (action as unknown as {value: View}).value,
					};
				}
				return state;
			},
		},
	});
}

function renderWrapper(view: View, ui?: ReactNode, outside?: HTMLElement) {
	const store = createStore(view);
	if (outside) {
		document.body.append(outside);
	}

	const result = render(
		<Provider store={store}>
			<AppWrapper>
				{ui ?? (
					<button type="button" data-testid="inside">
						inside
					</button>
				)}
			</AppWrapper>
		</Provider>,
	);

	return {store, ...result};
}

describe("AppWrapper overlay chrome", () => {
	beforeEach(() => {
		setDocumentLanguage("en");
		vi.mocked(announceStatus).mockClear();
	});

	afterEach(() => {
		cleanup();
		document.body.replaceChildren();
		setDocumentLanguage("de");
	});

	it("is a normal landmark-free container in desktop view", () => {
		renderWrapper(VIEW_DESKTOP);

		expect(screen.queryByRole("dialog")).toBeNull();
		expect(document.querySelector(".ms3-wrapper--desktop")).toBeTruthy();
	});

	it("exposes a named modal dialog in fullscreen and mapOnly", () => {
		const {unmount} = renderWrapper(VIEW_FULLSCREEN);
		const fullscreen = screen.getByRole("dialog", {name: "Fullscreen map"});
		expect(fullscreen.getAttribute("aria-modal")).toBe("true");
		expect(fullscreen.getAttribute("tabindex")).toBe("-1");
		expect(fullscreen.textContent).toContain("Press Escape to exit");
		unmount();

		renderWrapper(VIEW_MAP_ONLY);
		expect(screen.getByRole("dialog", {name: "Map"})).toBeTruthy();
	});

	it.each([
		[VIEW_FULLSCREEN, VIEW_DESKTOP],
		[VIEW_MAP_ONLY, VIEW_MOBILE],
	] as const)(
		"leaves the %s view when it gets removed",
		async (view, expected) => {
			const {store, unmount} = renderWrapper(view);
			unmount();
			await Promise.resolve();
			expect(store.getState().app.view).toBe(expected);
		},
	);

	it("keeps the view when the host moves the app within its layout", async () => {
		const store = createStore(VIEW_FULLSCREEN);
		const {rerender} = render(<AppWrapper key="page" />, {
			wrapper: ({children}) => (
				<Provider store={store}>{children}</Provider>
			),
		});
		rerender(<AppWrapper key="map" />);
		await Promise.resolve();
		expect(store.getState().app.view).toBe(VIEW_FULLSCREEN);
	});

	it("does not leave the view when Strict Mode repeats the effects", async () => {
		const store = createStore(VIEW_FULLSCREEN);
		render(
			<StrictMode>
				<Provider store={store}>
					<AppWrapper />
				</Provider>
			</StrictMode>,
		);
		await Promise.resolve();
		expect(store.getState().app.view).toBe(VIEW_FULLSCREEN);
	});

	it("inerts host-page siblings while overlay chrome is open", () => {
		const outside = document.createElement("button");
		outside.type = "button";
		outside.textContent = "host nav";
		renderWrapper(VIEW_FULLSCREEN, undefined, outside);

		expect(outside.hasAttribute("inert")).toBe(true);
		expect(screen.getByTestId("inside").hasAttribute("inert")).toBe(false);
	});

	it("leaves react-aria overlay-container siblings interactive", () => {
		const portal = document.createElement("div");
		portal.setAttribute("data-overlay-container", "");
		const dialog = document.createElement("div");
		dialog.setAttribute("role", "dialog");
		const button = document.createElement("button");
		button.type = "button";
		button.textContent = "Google Maps";
		dialog.append(button);
		portal.append(dialog);
		renderWrapper(VIEW_MAP_ONLY, undefined, portal);

		expect(portal.hasAttribute("inert")).toBe(false);
		expect(button.hasAttribute("inert")).toBe(false);
	});

	it("inerts overlay-provider siblings that do not host a dialog", () => {
		const provider = document.createElement("div");
		provider.setAttribute("data-overlay-container", "");
		const button = document.createElement("button");
		button.type = "button";
		button.textContent = "host nav";
		provider.append(button);
		renderWrapper(VIEW_MAP_ONLY, undefined, provider);

		expect(provider.hasAttribute("inert")).toBe(true);
	});

	it("un-inerts an overlay container after a dialog mounts into it", async () => {
		const provider = document.createElement("div");
		provider.setAttribute("data-overlay-container", "");
		renderWrapper(VIEW_MAP_ONLY, undefined, provider);
		expect(provider.hasAttribute("inert")).toBe(true);

		const dialog = document.createElement("div");
		dialog.setAttribute("role", "dialog");
		const button = document.createElement("button");
		button.type = "button";
		button.textContent = "Google Maps";
		dialog.append(button);
		provider.append(dialog);

		await waitFor(() => {
			expect(provider.hasAttribute("inert")).toBe(false);
		});
	});

	it("leaves data-ms3-portal siblings interactive while overlay chrome is open", () => {
		const portal = document.createElement("div");
		portal.setAttribute("data-ms3-portal", "");
		const button = document.createElement("button");
		button.type = "button";
		button.textContent = "portal control";
		portal.append(button);
		renderWrapper(VIEW_MAP_ONLY, undefined, portal);

		expect(portal.hasAttribute("inert")).toBe(false);
		expect(button.hasAttribute("inert")).toBe(false);
	});

	it("inerts host nodes inserted while overlay chrome stays open", async () => {
		renderWrapper(VIEW_FULLSCREEN);

		const lateBanner = document.createElement("div");
		lateBanner.append(document.createElement("button"));
		document.body.append(lateBanner);

		await waitFor(() => {
			expect(lateBanner.hasAttribute("inert")).toBe(true);
		});
	});

	it("announces the overlay when the view changes after mount", async () => {
		const {store} = renderWrapper(VIEW_DESKTOP);
		expect(announceStatus).not.toHaveBeenCalled();

		act(() => {
			store.dispatch({type: SET_VIEW, value: VIEW_FULLSCREEN});
		});

		await waitFor(() => {
			expect(announceStatus).toHaveBeenCalledWith(
				"Fullscreen map. Press Escape to exit",
			);
		});
	});

	it("leaves host siblings reachable in mobile view", () => {
		const outside = document.createElement("button");
		outside.type = "button";
		outside.textContent = "host nav";
		renderWrapper(VIEW_MOBILE, undefined, outside);

		expect(outside.hasAttribute("inert")).toBe(false);
	});

	it("exits fullscreen to desktop on Escape", () => {
		const {store} = renderWrapper(VIEW_FULLSCREEN);
		const dialog = screen.getByRole("dialog");

		fireEvent.keyDown(dialog, {key: "Escape"});

		expect(store.getState().app.view).toBe(VIEW_DESKTOP);
		expect(screen.queryByRole("dialog")).toBeNull();
	});

	it("exits mapOnly to mobile on Escape", () => {
		const {store} = renderWrapper(VIEW_MAP_ONLY);
		fireEvent.keyDown(screen.getByRole("dialog"), {key: "Escape"});
		expect(store.getState().app.view).toBe(VIEW_MOBILE);
	});

	it("does not exit overlay chrome when a nested platform modal is open", () => {
		const nested = document.createElement("dialog");
		nested.setAttribute("open", "");
		document.body.append(nested);

		const {store} = renderWrapper(VIEW_FULLSCREEN);
		fireEvent.keyDown(
			screen.getByRole("dialog", {name: "Fullscreen map"}),
			{key: "Escape"},
		);

		expect(store.getState().app.view).toBe(VIEW_FULLSCREEN);
	});

	it("keeps Tab inside the overlay chrome", () => {
		const outside = document.createElement("button");
		outside.type = "button";
		outside.textContent = "host nav";
		renderWrapper(
			VIEW_FULLSCREEN,
			<>
				<button type="button">first</button>
				<button type="button">last</button>
			</>,
			outside,
		);

		screen.getByRole("button", {name: "last"}).focus();
		fireEvent.keyDown(document, {key: "Tab"});

		expect(document.activeElement).not.toBe(outside);
		expect(
			screen.getByRole("dialog").contains(document.activeElement),
		).toBe(true);
	});
	it("does not exit fullscreen when Escape dismisses an inner sheet", () => {
		const dismiss = vi.fn();
		const {store} = renderWrapper(
			VIEW_FULLSCREEN,
			<BottomSheet label="Details" onDismiss={dismiss}>
				<button type="button">inner</button>
			</BottomSheet>,
		);
		fireEvent.keyDown(screen.getByRole("button", {name: "inner"}), {
			key: "Escape",
		});
		expect(dismiss).toHaveBeenCalledOnce();
		expect(store.getState().app.view).toBe(VIEW_FULLSCREEN);
	});

	it("restores focus to an outside opener when exiting overlay chrome", () => {
		const opener = document.createElement("button");
		opener.type = "button";
		opener.textContent = "open map";
		const {store} = renderWrapper(VIEW_DESKTOP, undefined, opener);
		opener.focus();
		expect(document.activeElement).toBe(opener);

		act(() => {
			store.dispatch({type: SET_VIEW, value: VIEW_FULLSCREEN});
		});

		const dialog = screen.getByRole("dialog", {name: "Fullscreen map"});
		expect(opener.hasAttribute("inert")).toBe(true);
		expect(dialog.contains(document.activeElement)).toBe(true);

		fireEvent.keyDown(dialog, {key: "Escape"});

		expect(store.getState().app.view).toBe(VIEW_DESKTOP);
		expect(opener.hasAttribute("inert")).toBe(false);
		expect(document.activeElement).toBe(opener);
	});

	describe("with a list that the overlay view unmounts", () => {
		function Details() {
			const ref = useRef<HTMLDivElement>(null);
			useEffect(() => ref.current?.focus(), []);
			return <div ref={ref} tabIndex={-1} data-testid="details" />;
		}

		function List({rows}: {rows: string[]}) {
			const view = useSelector(
				(state: {app: AppSlice}) => state.app.view,
			);
			return view === VIEW_MAP_ONLY ? (
				<Details />
			) : (
				rows.map((id, index) => (
					<button
						key={id}
						type="button"
						data-ms3-list-nav={id}
						tabIndex={index === 0 ? 0 : -1}
					>
						{id}
					</button>
				))
			);
		}

		const openAndClose = (
			store: ReturnType<typeof createStore>,
			whileOpen = () => {},
		) => {
			act(() => {
				store.dispatch({type: SET_VIEW, value: VIEW_MAP_ONLY});
			});
			expect(document.activeElement).toBe(screen.getByTestId("details"));
			whileOpen();
			act(() => {
				store.dispatch({type: SET_VIEW, value: VIEW_MOBILE});
			});
		};

		it("returns focus to the row that opened the details", () => {
			const {store} = renderWrapper(
				VIEW_MOBILE,
				<List rows={["a", "b", "c"]} />,
			);
			const row = screen.getByRole("button", {name: "b"});
			row.focus();

			openAndClose(store);

			expect(row.isConnected).toBe(false);
			expect(document.activeElement).toBe(
				screen.getByRole("button", {name: "b"}),
			);
		});

		it("returns to a clicked row in browsers that do not focus it", () => {
			const {store} = renderWrapper(
				VIEW_MOBILE,
				<List rows={["a", "b", "c"]} />,
			);
			screen.getByRole("button", {name: "a"}).focus();
			fireEvent.click(screen.getByRole("button", {name: "c"}));

			openAndClose(store);

			expect(document.activeElement).toBe(
				screen.getByRole("button", {name: "c"}),
			);
		});

		it("falls back to the first row if the opener is gone", () => {
			const {store, rerender} = renderWrapper(
				VIEW_MOBILE,
				<List rows={["a", "b"]} />,
			);
			screen.getByRole("button", {name: "b"}).focus();

			openAndClose(store, () =>
				rerender(
					<Provider store={store}>
						<AppWrapper>
							<List rows={["a"]} />
						</AppWrapper>
					</Provider>,
				),
			);

			expect(document.activeElement).toBe(
				screen.getByRole("button", {name: "a"}),
			);
		});

		it("treats a custom row with an empty data-ms3-list-nav as a list row", () => {
			function CustomList() {
				const view = useSelector(
					(state: {app: AppSlice}) => state.app.view,
				);
				return view === VIEW_MAP_ONLY ? (
					<div tabIndex={-1} data-testid="details" />
				) : (
					<>
						<button type="button" data-ms3-list-nav="" tabIndex={0}>
							first
						</button>
						<button
							type="button"
							data-ms3-list-nav=""
							tabIndex={-1}
						>
							second
						</button>
					</>
				);
			}
			const {store} = renderWrapper(VIEW_MOBILE, <CustomList />);
			screen.getByRole("button", {name: "second"}).focus();

			act(() => {
				store.dispatch({type: SET_VIEW, value: VIEW_MAP_ONLY});
			});
			expect(document.activeElement).toBe(screen.getByRole("dialog"));
			act(() => {
				store.dispatch({type: SET_VIEW, value: VIEW_MOBILE});
			});

			expect(document.activeElement).toBe(
				screen.getByRole("button", {name: "first"}),
			);
		});

		it("falls back to the first focusable row when none has tabIndex 0", () => {
			function RovingList({rows}: {rows: string[]}) {
				const view = useSelector(
					(state: {app: AppSlice}) => state.app.view,
				);
				return view === VIEW_MAP_ONLY ? (
					<Details />
				) : (
					rows.map((id) => (
						<button
							key={id}
							type="button"
							data-ms3-list-nav={id}
							tabIndex={-1}
						>
							{id}
						</button>
					))
				);
			}
			const {store, rerender} = renderWrapper(
				VIEW_MOBILE,
				<RovingList rows={["a", "b"]} />,
			);
			screen.getByRole("button", {name: "b"}).focus();

			openAndClose(store, () =>
				rerender(
					<Provider store={store}>
						<AppWrapper>
							<RovingList rows={["a"]} />
						</AppWrapper>
					</Provider>,
				),
			);

			expect(document.activeElement).toBe(
				screen.getByRole("button", {name: "a"}),
			);
		});
	});

	it("takes focus from a control that the overlay view hides", () => {
		const {store} = renderWrapper(VIEW_MOBILE);
		const toggle = screen.getByTestId("inside");
		let isHidden = false;
		toggle.checkVisibility = () => !isHidden;
		toggle.focus();

		isHidden = true;
		act(() => {
			store.dispatch({type: SET_VIEW, value: VIEW_MAP_ONLY});
		});
		expect(document.activeElement).toBe(screen.getByRole("dialog"));

		isHidden = false;
		act(() => {
			store.dispatch({type: SET_VIEW, value: VIEW_MOBILE});
		});
		expect(document.activeElement).toBe(toggle);
	});

	it("pauses focus containment while a nested platform modal is open", () => {
		renderWrapper(
			VIEW_FULLSCREEN,
			<>
				<button type="button">inside first</button>
				<button type="button">inside last</button>
			</>,
		);

		const nested = document.createElement("dialog");
		nested.setAttribute("open", "");
		const nestedButton = document.createElement("button");
		nestedButton.type = "button";
		nestedButton.textContent = "nested modal button";
		nested.append(nestedButton);
		document.body.append(nested);

		nestedButton.focus();
		expect(document.activeElement).toBe(nestedButton);
	});

	it("does not exit fullscreen when Escape closes an inner FilterToggleControl", () => {
		const {store} = renderWrapper(
			VIEW_FULLSCREEN,
			<FilterToggleControl
				buttonClassName="closed"
				buttonActiveClassName="open"
				title="Filter by tags …"
			>
				<button type="button">tag option</button>
			</FilterToggleControl>,
		);

		fireEvent.click(screen.getByRole("button", {name: "Filter by tags …"}));
		const tagOption = screen.getByRole("button", {name: "tag option"});
		fireEvent.keyDown(tagOption, {key: "Escape"});

		expect(
			screen.queryByRole("dialog", {name: "Filter by tags …"}),
		).toBeNull();
		expect(store.getState().app.view).toBe(VIEW_FULLSCREEN);
	});

	it("returns stray focus outside overlay chrome when no nested modal is open", () => {
		const outside = document.createElement("button");
		outside.type = "button";
		outside.textContent = "host nav";
		renderWrapper(VIEW_FULLSCREEN, undefined, outside);

		const inside = screen.getByTestId("inside");
		inside.focus();
		expect(document.activeElement).toBe(inside);

		outside.focus();
		expect(document.activeElement).toBe(inside);
	});

	it("lets a nested react-modal take focus and restores it on close without exiting fullscreen", async () => {
		function ModalOpener() {
			const [open, setOpen] = useState(false);
			return (
				<>
					<button type="button" onClick={() => setOpen(true)}>
						open modal
					</button>
					<Modal
						isOpen={open}
						contentLabel="nested"
						headline="nested"
						onRequestClose={() => setOpen(false)}
					>
						<button type="button">in modal</button>
					</Modal>
				</>
			);
		}

		const {container, store} = renderWrapper(
			VIEW_FULLSCREEN,
			<ModalOpener />,
		);
		configureReactModalAppElement(container);

		const opener = screen.getByRole("button", {name: "open modal"});
		opener.focus();
		fireEvent.click(opener);

		const modal = await screen.findByRole("dialog", {name: "nested"});
		await waitFor(() => {
			expect(modal.contains(document.activeElement)).toBe(true);
		});

		fireEvent.keyDown(modal, {
			key: "Escape",
			code: "Escape",
		});
		await waitFor(() => {
			expect(document.querySelector(".ReactModal__Content")).toBeNull();
			expect(document.activeElement).toBe(opener);
		});
		expect(store.getState().app.view).toBe(VIEW_FULLSCREEN);
	});

	it("restores focus without throwing when unmounting fullscreen with an external opener", () => {
		const onError = vi.fn();
		window.addEventListener("error", onError);
		try {
			const opener = document.createElement("button");
			opener.type = "button";
			opener.textContent = "open map";
			document.body.append(opener);
			opener.focus();
			expect(document.activeElement).toBe(opener);

			const {store, unmount} = renderWrapper(VIEW_DESKTOP);
			act(() => {
				store.dispatch({type: SET_VIEW, value: VIEW_FULLSCREEN});
			});

			const dialog = screen.getByRole("dialog", {name: "Fullscreen map"});
			expect(opener.hasAttribute("inert")).toBe(true);
			expect(dialog.contains(document.activeElement)).toBe(true);

			expect(() => unmount()).not.toThrow();
			expect(onError).not.toHaveBeenCalled();
			expect(opener.hasAttribute("inert")).toBe(false);
			expect(document.activeElement).toBe(opener);
		} finally {
			window.removeEventListener("error", onError);
		}
	});

	it("restores focus cleanly when toggling fullscreen off programmatically", () => {
		const onError = vi.fn();
		window.addEventListener("error", onError);
		try {
			const opener = document.createElement("button");
			opener.type = "button";
			opener.textContent = "open map";
			document.body.append(opener);
			opener.focus();

			const {store} = renderWrapper(VIEW_FULLSCREEN);
			expect(opener.hasAttribute("inert")).toBe(true);

			act(() => {
				store.dispatch({type: SET_VIEW, value: VIEW_DESKTOP});
			});

			expect(onError).not.toHaveBeenCalled();
			expect(screen.queryByRole("dialog")).toBeNull();
			expect(opener.hasAttribute("inert")).toBe(false);
			expect(document.activeElement).toBe(opener);
		} finally {
			window.removeEventListener("error", onError);
		}
	});

	it("lets FilterToggleControl dismiss on outside pointerDown inside an enclosing OverlayProvider", () => {
		const store = createStore(VIEW_FULLSCREEN);
		render(
			<Provider store={store}>
				<OverlayProvider>
					<AppWrapper>
						<button type="button">map surface</button>
						<FilterToggleControl
							buttonClassName="closed"
							buttonActiveClassName="open"
							title="Filter by tags …"
						>
							<button type="button">tag option</button>
						</FilterToggleControl>
					</AppWrapper>
				</OverlayProvider>
			</Provider>,
		);

		fireEvent.click(screen.getByRole("button", {name: "Filter by tags …"}));
		expect(
			screen.getByRole("dialog", {name: "Filter by tags …"}),
		).toBeTruthy();

		fireEvent.pointerDown(
			screen.getByRole("button", {name: "map surface"}),
		);
		expect(
			screen.queryByRole("dialog", {name: "Filter by tags …"}),
		).toBeNull();
		expect(store.getState().app.view).toBe(VIEW_FULLSCREEN);
	});
});
