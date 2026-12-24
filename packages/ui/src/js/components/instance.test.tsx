import {StrictMode} from "react";

import {act, render} from "@testing-library/react";
import {afterEach, beforeEach, expect, it, vi} from "vitest";

import {load} from "@mapsight/core/lib/feature-sources/actions";

import {FEATURE_SOURCES} from "../config/constants/controllers";
import {xhrJsonRefreshing} from "../config/feature/sources";
import type {CreateOptions} from "../types";
import MapsightUi from "./instance";

const INTERVAL = 100;
const mapsightConfig = {
	featureSources: {
		places: xhrJsonRefreshing("https://example.org/places.json", INTERVAL),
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
	const createOptions: CreateOptions = {
		plugins: [
			[
				"load",
				{
					afterCreate: ({store}) => {
						store?.dispatch(load(FEATURE_SOURCES, "places"));
					},
				},
			],
		],
	};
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
