import {render} from "@testing-library/react";
import {afterEach, expect, it, vi} from "vitest";

import {load} from "@mapsight/core/lib/feature-sources/actions";

import MapsightUi from "./components/instance";
import {FEATURE_SOURCES} from "./config/constants/controllers";
import {xhrJson} from "./config/feature/sources";
import type {CreateOptions, MapsightUiStore} from "./types";

const page = window as Window & {_paq?: Array<unknown[]>};

afterEach(() => {
	delete page._paq;
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

async function loadBrokenSource(tracking?: CreateOptions["tracking"]) {
	const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
	vi.stubGlobal(
		"fetch",
		vi.fn(() => Promise.resolve(new Response("", {status: 404}))),
	);
	page._paq = [];
	let store: MapsightUiStore | undefined;
	const {unmount} = render(
		<MapsightUi
			styleFunction={() => undefined}
			baseMapsightConfig={{
				[FEATURE_SOURCES]: {places: xhrJson("/places.json")},
			}}
			createOptions={{
				tracking,
				plugins: [
					[
						"store",
						{
							afterCreate: (context) => {
								store = context.store;
							},
						},
					],
				],
			}}
		/>,
	);
	store!.dispatch(load(FEATURE_SOURCES, "places"));
	await vi.waitFor(() => expect(warn).toHaveBeenCalled());
	unmount();
}

it("passes broken feature sources to the tracking handler", async () => {
	const tracking = vi.fn();
	await loadBrokenSource(tracking);
	expect(tracking.mock.calls).toEqual([
		[{type: "sourceError", sourceId: "places", httpStatus: 404}],
	]);
});

it("does not send them to Matomo by default", async () => {
	await loadBrokenSource();
	expect(page._paq).toEqual([]);
});
