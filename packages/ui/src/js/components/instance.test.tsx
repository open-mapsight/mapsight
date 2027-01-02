import {StrictMode} from "react";

import {act, fireEvent, render, screen} from "@testing-library/react";
import {afterEach, beforeEach, expect, it, vi} from "vitest";

import {load} from "@mapsight/core/lib/feature-sources/actions";

import {useAppChannelDispatchEvent} from "../app-channel";
import {FEATURE_SOURCES} from "../config/constants/controllers";
import {xhrJsonRefreshing} from "../config/feature/sources";
import {createMapsightRuntimeScope} from "../runtime";
import type {CreateOptions, PluginInstance} from "../types";
import FeatureList from "./feature-list";
import MapsightUi from "./instance";

const INTERVAL = 100;
const mapsightConfig = {
	featureSources: {
		places: xhrJsonRefreshing("https://example.org/places.json", INTERVAL),
	},
};

const loadPlaces: PluginInstance = {
	afterCreate: ({store}) => {
		store?.dispatch(load(FEATURE_SOURCES, "places"));
	},
};

let fetch: ReturnType<typeof vi.fn>;

beforeEach(() => {
	vi.useFakeTimers();
	fetch = vi.fn(() =>
		Promise.resolve(
			new Response(
				JSON.stringify({type: "FeatureCollection", features: []}),
			),
		),
	);
	vi.stubGlobal("fetch", fetch);
});
afterEach(() => {
	vi.clearAllTimers();
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

it("stops refreshing sources after unmount, also in Strict Mode", async () => {
	const createOptions: CreateOptions = {plugins: [["load", loadPlaces]]};
	const {unmount} = render(
		<StrictMode>
			<MapsightUi
				styleFunction={() => undefined}
				baseMapsightConfig={mapsightConfig}
				createOptions={createOptions}
			/>
		</StrictMode>,
	);
	await act(() => vi.advanceTimersByTimeAsync(5 * INTERVAL + 20));
	expect(fetch.mock.calls.length).toBeGreaterThanOrEqual(5);

	const callsBeforeUnmount = fetch.mock.calls.length;
	unmount();
	await vi.advanceTimersByTimeAsync(10 * INTERVAL);
	expect(fetch).toHaveBeenCalledTimes(callsBeforeUnmount);
});

it("does not refresh after an unmount in a hidden page", async () => {
	const visibility = vi
		.spyOn(document, "visibilityState", "get")
		.mockReturnValue("visible");
	const setVisibility = (state: DocumentVisibilityState) => {
		visibility.mockReturnValue(state);
		document.dispatchEvent(new Event("visibilitychange"));
	};
	const {unmount} = render(
		<MapsightUi
			styleFunction={() => undefined}
			baseMapsightConfig={{
				featureSources: {
					places: xhrJsonRefreshing(
						"https://example.org/places.json",
						INTERVAL,
						{pauseWhenHidden: true},
					),
				},
			}}
			createOptions={{plugins: [["load", loadPlaces]]}}
		/>,
	);
	await act(() => vi.advanceTimersByTimeAsync(2 * INTERVAL + 40));
	const callsBeforeHiding = fetch.mock.calls.length;
	expect(callsBeforeHiding).toBeGreaterThanOrEqual(2);

	setVisibility("hidden");
	await act(() => vi.advanceTimersByTimeAsync(10 * INTERVAL));
	unmount();
	setVisibility("visible");
	await vi.advanceTimersByTimeAsync(10 * INTERVAL);
	expect(fetch).toHaveBeenCalledTimes(callsBeforeHiding);
	visibility.mockRestore();
});

it("calls the listeners of the host and of plugins once, also in Strict Mode", () => {
	function Sender() {
		const dispatchAppEvent = useAppChannelDispatchEvent();
		return (
			<button
				type="button"
				onClick={() => dispatchAppEvent(new Event("hostEvent"))}
			>
				Send
			</button>
		);
	}
	const listener = vi.fn();
	const pluginListener = vi.fn();
	const createOptions: CreateOptions = {
		appChannelListeners: [["hostEvent", listener]],
		plugins: [
			[
				"listens",
				{
					afterCreate: ({appChannelListeners}) => {
						appChannelListeners.push([
							"hostEvent",
							() => pluginListener(),
						]);
					},
				},
			],
		],
	};
	render(
		<StrictMode>
			<MapsightUi
				styleFunction={() => undefined}
				baseMapsightConfig={{}}
				createOptions={createOptions}
			>
				<Sender />
			</MapsightUi>
		</StrictMode>,
	);
	fireEvent.click(screen.getByRole("button", {name: "Send"}));
	expect(listener).toHaveBeenCalledOnce();
	expect(pluginListener).toHaveBeenCalledOnce();
});

it.each([
	["mobile", "64px"],
	// The app covers the page with its header.
	["fullscreen", "0px"],
] as const)(
	"lets the list header stick below the space of topOffsetForView (%s: %s)",
	(view, top) => {
		const createOptions: CreateOptions = {
			topOffsetForView: () => 64,
			uiState: {view},
			// Keeps the offset out of the other tests.
			runtimeScope: createMapsightRuntimeScope(),
		};
		const {container} = render(
			<MapsightUi
				styleFunction={() => undefined}
				baseMapsightConfig={{}}
				createOptions={createOptions}
			>
				<FeatureList />
			</MapsightUi>,
		);
		expect(
			container.querySelector<HTMLElement>(".ms3-list-header")!.style.top,
		).toBe(top);
	},
);
