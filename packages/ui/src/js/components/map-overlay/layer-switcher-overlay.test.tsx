import {StrictMode, useState} from "react";
import {OverlayProvider} from "react-aria";
import {Provider} from "react-redux";

import {configureStore} from "@reduxjs/toolkit";
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import {afterEach, beforeEach, describe, expect, it} from "vitest";

import {
	VIEW_DESKTOP,
	VIEW_FULLSCREEN,
	VIEW_MOBILE,
	type View,
} from "../../config/constants/app";
import {setDocumentLanguage} from "../../helpers/i18n";
import {configureReactModalAppElement} from "../../react-modal-app-element";
import AppWrapper from "../layout/wrapper";
import Modal from "../modal";
import LayerSwitcherOverlay from "./layer-switcher-overlay";

function createStore(view: View) {
	return configureStore({
		reducer: () => ({
			app: {view, map: {show: true}},
			map: {
				layers: {
					streets: {
						metaData: {
							title: "Streets",
							showInLayerSwitcher: true,
							isBaseLayer: true,
						},
						options: {visible: true},
					},
					parks: {
						metaData: {
							title: "Parks",
							showInLayerSwitcher: true,
						},
						options: {visible: false},
					},
				},
			},
			featureSources: {},
		}),
	});
}

function renderOverlay(view: View = VIEW_DESKTOP) {
	const store = createStore(view);
	const result = render(
		<Provider store={store}>
			<div>
				<button type="button">outside</button>
				<LayerSwitcherOverlay />
			</div>
		</Provider>,
	);
	configureReactModalAppElement(result.container);
	return result;
}

describe("LayerSwitcherOverlay", () => {
	beforeEach(() => {
		setDocumentLanguage("en");
	});

	afterEach(() => {
		cleanup();
		setDocumentLanguage("de");
	});

	it("toggles open -> closed -> open cleanly when clicking the trigger", () => {
		renderOverlay(VIEW_DESKTOP);

		const getTrigger = () =>
			screen.getByRole("button", {
				name: /open layer picker|close layer picker/i,
			});
		const press = (element: HTMLElement) => {
			fireEvent.pointerDown(element);
			fireEvent.pointerUp(element);
			fireEvent.click(element);
		};

		const trigger = getTrigger();
		expect(trigger.getAttribute("aria-expanded")).toBe("false");
		expect(trigger.getAttribute("aria-haspopup")).toBe("dialog");
		expect(trigger.getAttribute("aria-controls")).toBeNull();

		press(trigger);
		const dialog = screen.getByRole("dialog", {name: "Layers"});
		expect(trigger.getAttribute("aria-expanded")).toBe("true");
		expect(trigger.getAttribute("aria-controls")).toBe(dialog.id);

		// Clicking the trigger while already open must close it without re-opening.
		press(trigger);
		expect(trigger.getAttribute("aria-expanded")).toBe("false");
		expect(trigger.getAttribute("aria-controls")).toBeNull();
		expect(screen.queryByRole("dialog", {name: "Layers"})).toBeNull();

		press(trigger);
		expect(trigger.getAttribute("aria-expanded")).toBe("true");
		expect(screen.getByRole("dialog", {name: "Layers"})).toBeTruthy();
	});

	it("contains Tab focus inside the desktop panel and restores focus on Escape", async () => {
		renderOverlay(VIEW_DESKTOP);

		const trigger = screen.getByRole("button", {name: "open layer picker"});
		trigger.focus();
		fireEvent.click(trigger);

		const dialog = screen.getByRole("dialog", {name: "Layers"});
		await waitFor(() => {
			expect(dialog.contains(document.activeElement)).toBe(true);
		});

		const closeButton = within(dialog).getByRole("button", {
			name: "close layer picker",
		});
		closeButton.focus();
		fireEvent.keyDown(document, {key: "Tab"});
		expect(dialog.contains(document.activeElement)).toBe(true);
		expect(document.activeElement).not.toBe(
			screen.getByRole("button", {name: "outside"}),
		);

		fireEvent.keyDown(closeButton, {key: "Escape"});
		expect(screen.queryByRole("dialog", {name: "Layers"})).toBeNull();
		await waitFor(() => {
			expect(document.activeElement).toBe(trigger);
		});
	});

	it("dismisses on outside pointerDown and restores focus via the internal close button", async () => {
		renderOverlay(VIEW_DESKTOP);

		const trigger = screen.getByRole("button", {name: "open layer picker"});
		trigger.focus();
		fireEvent.click(trigger);
		expect(screen.getByRole("dialog", {name: "Layers"})).toBeTruthy();

		fireEvent.pointerDown(screen.getByRole("button", {name: "outside"}));
		expect(screen.queryByRole("dialog", {name: "Layers"})).toBeNull();

		trigger.focus();
		fireEvent.click(trigger);
		const dialog = screen.getByRole("dialog", {name: "Layers"});
		const closeButton = within(dialog).getByRole("button", {
			name: "close layer picker",
		});
		fireEvent.click(closeButton);
		expect(screen.queryByRole("dialog", {name: "Layers"})).toBeNull();
		await waitFor(() => {
			expect(document.activeElement).toBe(trigger);
		});
	});

	it("opens a named modal dialog in mobile view", async () => {
		renderOverlay(VIEW_MOBILE);

		const trigger = screen.getByRole("button", {name: "open layer picker"});
		fireEvent.click(trigger);
		// impatient, because the dialog is not there yet
		fireEvent.click(trigger);

		await screen.findByRole("dialog", {name: "Layers"});
		expect(trigger.getAttribute("aria-controls")).toBeNull();
	});

	it("keeps synchronous initial focus in a newly inserted dialog without retries", () => {
		renderOverlay(VIEW_DESKTOP);

		fireEvent.click(
			screen.getByRole("button", {name: "open layer picker"}),
		);
		expect(screen.getByRole("dialog", {name: "Layers"})).toBeTruthy();

		const nested = document.createElement("dialog");
		nested.setAttribute("open", "");
		const nestedButton = document.createElement("button");
		nestedButton.type = "button";
		nestedButton.textContent = "nested dialog action";
		nested.append(nestedButton);
		document.body.append(nested);

		try {
			nestedButton.focus();
			expect(document.activeElement).toBe(nestedButton);

			fireEvent.pointerDown(nestedButton);
			expect(screen.getByRole("dialog", {name: "Layers"})).toBeTruthy();
		} finally {
			nested.remove();
		}
	});

	it("keeps initial focus inside a nested ReactModal without retries", async () => {
		function OverlayWithModal() {
			const [open, setOpen] = useState(false);
			return (
				<div>
					<LayerSwitcherOverlay />
					<button type="button" onClick={() => setOpen(true)}>
						open nested modal
					</button>
					<Modal
						isOpen={open}
						contentLabel="nested"
						headline="nested"
						onRequestClose={() => setOpen(false)}
					>
						<button type="button">inside modal</button>
					</Modal>
				</div>
			);
		}

		const store = createStore(VIEW_DESKTOP);
		const {container} = render(
			<Provider store={store}>
				<OverlayWithModal />
			</Provider>,
		);
		configureReactModalAppElement(container);

		fireEvent.click(
			screen.getByRole("button", {name: "open layer picker"}),
		);
		expect(screen.getByRole("dialog", {name: "Layers"})).toBeTruthy();

		fireEvent.click(
			screen.getByRole("button", {name: "open nested modal"}),
		);

		const modalContent = await screen.findByRole("dialog", {
			name: "nested",
		});
		expect(modalContent.contains(document.activeElement)).toBe(true);

		const modalButton = screen.getByRole("button", {name: "inside modal"});
		modalButton.focus();
		expect(document.activeElement).toBe(modalButton);

		fireEvent.pointerDown(modalButton);
		expect(
			screen.getByRole("dialog", {name: "Layers", hidden: true}),
		).toBeTruthy();

		fireEvent.keyDown(modalContent, {
			key: "Escape",
			code: "Escape",
		});
		expect(document.querySelector(".ReactModal__Content")).toBeNull();
		expect(screen.getByRole("dialog", {name: "Layers"})).toBeTruthy();
	});

	it("dismisses on outside pointerDown when rendered inside fullscreen AppWrapper and OverlayProvider", () => {
		const store = createStore(VIEW_FULLSCREEN);
		render(
			<Provider store={store}>
				<OverlayProvider>
					<AppWrapper>
						<button type="button">map surface</button>
						<LayerSwitcherOverlay />
					</AppWrapper>
				</OverlayProvider>
			</Provider>,
		);

		fireEvent.click(
			screen.getByRole("button", {name: "open layer picker"}),
		);
		expect(screen.getByRole("dialog", {name: "Layers"})).toBeTruthy();

		fireEvent.pointerDown(
			screen.getByRole("button", {name: "map surface"}),
		);
		expect(screen.queryByRole("dialog", {name: "Layers"})).toBeNull();
	});

	it("preserves initial focus inside desktop layer switcher and restores opener focus on Escape under React StrictMode", async () => {
		const store = createStore(VIEW_DESKTOP);
		render(
			<StrictMode>
				<Provider store={store}>
					<div>
						<button type="button">outside</button>
						<LayerSwitcherOverlay />
					</div>
				</Provider>
			</StrictMode>,
		);

		const trigger = screen.getByRole("button", {name: "open layer picker"});
		trigger.focus();
		fireEvent.keyDown(trigger, {key: "Enter"});
		fireEvent.keyUp(trigger, {key: "Enter"});

		const dialog = screen.getByRole("dialog", {name: "Layers"});
		await waitFor(() => {
			expect(dialog.contains(document.activeElement)).toBe(true);
		});

		fireEvent.keyDown(document.activeElement as HTMLElement, {
			key: "Escape",
		});
		expect(screen.queryByRole("dialog", {name: "Layers"})).toBeNull();
		await waitFor(() => {
			expect(document.activeElement).toBe(trigger);
		});
	});
});
