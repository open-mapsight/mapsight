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

/** Time until an answer arrives, or until it fails with `isDown`. */
type Answer = {latency?: number; isDown?: boolean};

/** A store whose parks could not be loaded, and a server to try it again. */
async function setup(list: string) {
	const server = {
		requests: [] as string[],
		/** Answers to the next requests, otherwise the server is fine. */
		answers: [] as Answer[],
	};
	vi.stubGlobal("fetch", async (url: string) => {
		const {pathname} = new URL(url);
		server.requests.push(pathname);
		const {latency = 0, isDown = false} = server.answers.shift() ?? {};
		await new Promise((resolve) => setTimeout(resolve, latency));
		return isDown
			? new Response(null, {status: 503})
			: Response.json({type: "FeatureCollection", features: []});
	});
	const store = createMapsightStore(
		{[FEATURE_SOURCES]: new FeatureSourcesController(FEATURE_SOURCES)},
		{},
		{
			[FEATURE_SOURCES]: {
				parks: xhrJson("/parks.json"),
				cafes: xhrJson("/cafes.json"),
				pools: xhrJson("/pools.json"),
				all: combinedFeatureSource(["parks", "cafes", "parks"]),
				both: combinedFeatureSource(["parks", "pools"]),
			},
		},
	);
	server.answers = [{isDown: true}, {}, {isDown: true}];
	for (const id of ["parks", "cafes", "pools"]) {
		store.dispatch(load(FEATURE_SOURCES, id));
	}
	render(
		<Provider store={store}>
			<List featureSourceId={list} />
		</Provider>,
	);
	await wait(1000);
	server.requests = [];
	return {store, server};
}

const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const getButton = () => screen.queryByRole("button", {name: "Try again"});

it.each([
	{list: "parks", retried: ["/parks.json"]},
	// Only the member that failed, the other one has its data.
	{list: "all", retried: ["/parks.json"]},
	{list: "both", retried: ["/parks.json", "/pools.json"]},
])("loads what failed again for the list $list", async ({list, retried}) => {
	const {server} = await setup(list);
	fireEvent.click(getButton()!);
	await wait(1000);
	expect(server.requests).toEqual(retried);
	expect(getButton()).toBeNull();
});

it.each(["parks", "all"])(
	"sends one request for several clicks in the list %s",
	async (list) => {
		const {store, server} = await setup(list);
		// A second request would fail, after the first one brought the data.
		server.answers = [{latency: 500}, {latency: 600, isDown: true}];
		const button = getButton()!;
		button.focus();
		fireEvent.click(button);
		fireEvent.click(button);
		await wait(100);
		fireEvent.click(button);
		await wait(100);
		expect(server.requests).toEqual(["/parks.json"]);
		// The button stays where it is, with the focus.
		expect(getButton()).toBe(button);
		expect(document.activeElement).toBe(button);

		await wait(1000);
		expect(server.requests).toEqual(["/parks.json"]);
		expect(getButton()).toBeNull();
		const {parks} = store.getState()[
			FEATURE_SOURCES
		] as FeatureSourcesState;
		expect(parks!.error).toBeUndefined();
		expect(parks!.data).toBeTruthy();
	},
);

it("does not repeat a request of the host that is still running", async () => {
	const {store, server} = await setup("both");
	server.answers = [{latency: 500}];
	store.dispatch(load(FEATURE_SOURCES, "parks", {forceRefresh: true}));
	await wait(100);
	fireEvent.click(getButton()!);
	await wait(1000);
	expect(server.requests).toEqual(["/parks.json", "/pools.json"]);
});

it("can try again after another failure", async () => {
	const {server} = await setup("parks");
	server.answers = [{isDown: true}];
	fireEvent.click(getButton()!);
	await wait(1000);
	fireEvent.click(getButton()!);
	await wait(1000);
	expect(server.requests).toEqual(["/parks.json", "/parks.json"]);
	expect(getButton()).toBeNull();
});
