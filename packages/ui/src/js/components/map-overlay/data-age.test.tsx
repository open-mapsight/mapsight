import {type ReactNode, StrictMode} from "react";
import {hydrateRoot} from "react-dom/client";
import {renderToString} from "react-dom/server";
import {Provider} from "react-redux";

import {configureStore} from "@reduxjs/toolkit";
import {act, cleanup, render} from "@testing-library/react";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {announceStatus} from "../../helpers/announce-status";
import {ComponentsContext} from "../../helpers/components";
import {setDocumentLanguage} from "../../helpers/i18n";
import DataAge from "./data-age";

vi.mock("../../helpers/announce-status", () => ({announceStatus: vi.fn()}));

const MINUTE = 60_000;
const STALE_AFTER = 10 * MINUTE;
/** The tests run in the time zone of the machine, like a browser. */
const NOW = new Date(2026, 4, 4, 14, 5).getTime();

type State = {loadedAt?: number | null; isVisible?: boolean};

function createStore(initial: State) {
	return configureStore({
		reducer: (
			state: State = initial,
			action: {type: string; change?: State},
		) => (action.type === "change" ? {...state, ...action.change} : state),
	});
}

/** The parts of the application state that the line reads. */
const toAppState = ({loadedAt, isVisible = true}: State) => ({
	map: {
		visibleLayers: isVisible ? ["docks"] : [],
		layers: {
			docks: {
				type: "VectorLayer",
				options: {
					source: {
						type: "VectorFeatureSource",
						options: {featureSourceId: "docks"},
					},
				},
			},
		},
	},
	featureSources: {
		docks: {type: "xhr-json", staleAfter: STALE_AFTER, loadedAt},
	},
});

function createApp(initial: State = {loadedAt: NOW}) {
	const store = createStore(initial);
	const appStore = {
		...store,
		getState: (() => {
			let state = store.getState();
			let appState = toAppState(state);
			return () => {
				if (state !== store.getState()) {
					state = store.getState();
					appState = toAppState(state);
				}
				return appState;
			};
		})(),
	} as unknown as typeof store;
	const wrap = (children: ReactNode) => (
		<StrictMode>
			<Provider store={appStore}>{children}</Provider>
		</StrictMode>
	);
	return {
		wrap,
		change: (change: State) =>
			act(() => {
				store.dispatch({type: "change", change});
			}),
	};
}

const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

const getLine = () => document.querySelector<HTMLElement>(".ms3-data-age");
const getText = () => getLine()?.textContent?.replaceAll(/\s+/g, " ").trim();

function setVisibility(state: DocumentVisibilityState) {
	vi.spyOn(document, "visibilityState", "get").mockReturnValue(state);
	document.dispatchEvent(new Event("visibilitychange"));
}

beforeEach(() => {
	vi.useFakeTimers({now: NOW});
	setDocumentLanguage("en");
	setVisibility("visible");
});

afterEach(() => {
	cleanup();
	document.body.innerHTML = "";
	vi.useRealTimers();
	vi.restoreAllMocks();
	vi.mocked(announceStatus).mockClear();
	setDocumentLanguage("de");
});

describe("age of the data on the map", () => {
	it("shows the time of loading", () => {
		const app = createApp();
		render(app.wrap(<DataAge />));
		expect(getText()).toBe("Data loaded: 2:05 PM");
		expect(getLine()?.querySelector("time")?.dateTime).toBe(
			new Date(NOW).toISOString(),
		);
	});

	it.each([
		["de", "Daten geladen: 14:05"],
		["de_DE", "Daten geladen: 14:05"],
		["en-GB", "Data loaded: 14:05"],
	])("formats the time for pages in %s", (language, text) => {
		setDocumentLanguage(language);
		render(createApp().wrap(<DataAge />));
		expect(getText()).toBe(text);
	});

	it("adds the date to a time that is not today", async () => {
		setDocumentLanguage("de");
		render(createApp().wrap(<DataAge />));
		await wait(10 * 60 * MINUTE);
		expect(getText()).toBe(
			"Daten sind möglicherweise veraltet Daten geladen: 04.05.2026, 14:05",
		);
	});

	it("has a timer only while a visible layer has such a source", () => {
		const app = createApp({loadedAt: NOW, isVisible: false});
		const {unmount} = render(app.wrap(<DataAge />));
		expect(vi.getTimerCount()).toBe(0);
		app.change({isVisible: true});
		expect(vi.getTimerCount()).toBeGreaterThan(0);
		app.change({isVisible: false});
		expect(vi.getTimerCount()).toBe(0);
		unmount();
	});

	it("shows nothing without a time", () => {
		const app = createApp({loadedAt: null});
		render(app.wrap(<DataAge />));
		expect(getLine()).toBeNull();
		app.change({loadedAt: NOW});
		expect(getLine()).not.toBeNull();
		app.change({isVisible: false});
		expect(getLine()).toBeNull();
	});

	it("says when the data may be out of date, and when it is fresh again", async () => {
		const app = createApp();
		render(app.wrap(<DataAge />));
		await wait(STALE_AFTER - 5000);
		expect(getText()).toBe("Data loaded: 2:05 PM");
		expect(announceStatus).not.toHaveBeenCalled();

		await wait(5000);
		expect(getText()).toBe("Data may be out of date Data loaded: 2:05 PM");
		await wait(STALE_AFTER);
		expect(announceStatus).toHaveBeenCalledOnce();
		expect(announceStatus).toHaveBeenLastCalledWith(
			"Data may be out of date. Data loaded: 2:05 PM",
		);

		app.change({loadedAt: Date.now()});
		expect(getText()).toBe("Data loaded: 2:25 PM");
		expect(announceStatus).toHaveBeenCalledTimes(2);
		expect(announceStatus).toHaveBeenLastCalledWith("Data loaded: 2:25 PM");
	});

	it("does not announce a refresh", async () => {
		const app = createApp();
		render(app.wrap(<DataAge />));
		for (let i = 0; i < 5; i++) {
			await wait(MINUTE);
			app.change({loadedAt: Date.now()});
		}
		expect(getText()).toBe("Data loaded: 2:10 PM");
		expect(announceStatus).not.toHaveBeenCalled();
		// The line is no live region that screen readers follow by themselves.
		expect(
			getLine()?.closest("[aria-live], [role=status], [role=alert]"),
		).toBeNull();
	});

	it("does not announce when the outdated layer is hidden", async () => {
		const app = createApp();
		render(app.wrap(<DataAge />));
		await wait(STALE_AFTER);
		app.change({isVisible: false});
		expect(announceStatus).toHaveBeenCalledOnce();
	});

	it("lets a source refresh first when the visitor returns to the page", async () => {
		const app = createApp();
		render(app.wrap(<DataAge />));
		await wait(MINUTE);
		setVisibility("hidden");
		await wait(60 * MINUTE);
		expect(announceStatus).not.toHaveBeenCalled();

		setVisibility("visible");
		await wait(1000);
		app.change({loadedAt: Date.now()});
		await wait(MINUTE);
		expect(getText()).toBe("Data loaded: 3:06 PM");
		expect(announceStatus).not.toHaveBeenCalled();
	});

	it("says so soon after the return if no new data arrives", async () => {
		render(createApp().wrap(<DataAge />));
		await wait(MINUTE);
		setVisibility("hidden");
		await wait(60 * MINUTE);
		setVisibility("visible");
		await wait(10_000);
		expect(getText()).toContain("Data may be out of date");
		expect(announceStatus).toHaveBeenCalledOnce();
	});

	it("leaves the time to the browser when a server renders the page", async () => {
		const app = createApp();
		const html = renderToString(app.wrap(<DataAge />));
		expect(html).toBe("");

		const container = document.createElement("div");
		document.body.append(container);
		const onRecoverableError = vi.fn();
		const root = await act(() =>
			Promise.resolve(
				hydrateRoot(container, app.wrap(<DataAge />), {
					onRecoverableError,
				}),
			),
		);
		expect(getText()).toBe("Data loaded: 2:05 PM");
		expect(onRecoverableError).not.toHaveBeenCalled();
		act(() => root.unmount());
	});

	it("stops its clock when it is gone", () => {
		const {unmount} = render(createApp().wrap(<DataAge />));
		expect(vi.getTimerCount()).toBe(1);
		unmount();
		expect(vi.getTimerCount()).toBe(0);
	});

	it("can be replaced by the host", () => {
		render(
			createApp().wrap(
				<ComponentsContext.Provider
					value={{MapOverlayDataAge: () => <i>Host</i>}}
				>
					<DataAge />
				</ComponentsContext.Provider>,
			),
		);
		expect(getLine()).toBeNull();
		expect(document.querySelector("i")?.textContent).toBe("Host");
	});
});
