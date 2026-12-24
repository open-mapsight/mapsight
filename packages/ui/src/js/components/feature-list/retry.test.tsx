import {Provider, useSelector} from "react-redux";

import {act, cleanup, fireEvent, render, screen} from "@testing-library/react";
import {afterEach, beforeEach, expect, it, vi} from "vitest";

import {createMapsightStore} from "@mapsight/core";
import {load} from "@mapsight/core/lib/feature-sources/actions";
import {FeatureSourcesController} from "@mapsight/core/lib/feature-sources/controller";
import type {FeatureSourcesState} from "@mapsight/core/lib/feature-sources/types";

import {FEATURE_SOURCES} from "../../config/constants/controllers";
import {combinedFeatureSource, xhrJson} from "../../config/feature/sources";
import {setDocumentLanguage} from "../../helpers/i18n";
import {
	FeatureListContextProvider,
	type FeatureListContextValue,
} from "./context";
import FeatureListGroupedContent from "./grouped-content";

beforeEach(() => {
	vi.useFakeTimers();
	vi.spyOn(console, "warn").mockImplementation(() => {});
	setDocumentLanguage("en");
});
afterEach(() => {
	cleanup();
	vi.useRealTimers();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
	setDocumentLanguage("de");
});

function List({featureSourceId}: {featureSourceId: string}) {
	const featureSource = useSelector(
		(state: Record<string, FeatureSourcesState>) =>
			state[FEATURE_SOURCES]![featureSourceId],
	);
	const value = {
		state: {filteredFeatures: [], featureSourceId, featureSource},
		listUiOptions: {renderAs: "ul"},
		enableKeyboardControl: false,
		itemProps: {},
	} as unknown as FeatureListContextValue;
	return (
		<FeatureListContextProvider value={value}>
			<FeatureListGroupedContent />
		</FeatureListContextProvider>
	);
}

it.each([
	{list: "parks", retried: ["/parks.json"]},
	// Only the member that failed, the other one has its data.
	{list: "all", retried: ["/parks.json"]},
])(
	"loads the failed source again for the list $list",
	async ({list, retried}) => {
		let isDown = true;
		const requests: string[] = [];
		vi.stubGlobal("fetch", (url: string) => {
			const {pathname} = new URL(url);
			requests.push(pathname);
			return Promise.resolve(
				isDown && pathname === "/parks.json"
					? new Response(null, {status: 503})
					: Response.json({type: "FeatureCollection", features: []}),
			);
		});
		const store = createMapsightStore(
			{[FEATURE_SOURCES]: new FeatureSourcesController(FEATURE_SOURCES)},
			{},
			{
				[FEATURE_SOURCES]: {
					parks: xhrJson("/parks.json"),
					cafes: xhrJson("/cafes.json"),
					all: combinedFeatureSource(["parks", "cafes"]),
				},
			},
		);
		store.dispatch(load(FEATURE_SOURCES, "parks"));
		store.dispatch(load(FEATURE_SOURCES, "cafes"));
		render(
			<Provider store={store}>
				<List featureSourceId={list} />
			</Provider>,
		);
		const wait = () => act(() => vi.advanceTimersByTimeAsync(1000));
		await wait();

		isDown = false;
		requests.length = 0;
		fireEvent.click(screen.getByRole("button", {name: "Try again"}));
		await wait();
		expect(requests).toEqual(retried);
		expect(screen.queryByRole("button", {name: "Try again"})).toBeNull();
	},
);
