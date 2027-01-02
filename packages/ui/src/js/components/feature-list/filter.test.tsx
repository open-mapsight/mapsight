import {type ReactNode} from "react";
import {renderToString} from "react-dom/server";
import {Provider, useSelector} from "react-redux";

import {configureStore} from "@reduxjs/toolkit";
import {act, cleanup, fireEvent, render, screen} from "@testing-library/react";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {announceStatus} from "../../helpers/announce-status";
import {create} from "../../index";
import createViewPermalinkPlugin, {
	type ViewPermalinkPlugin,
} from "../../plugins/browser/view-permalink";
import {FILTER_LIST_QUERY, filterListQuery} from "../../store/actions";
import type {MapsightUiFeature} from "../../types";
import {
	FeatureListContextProvider,
	type FeatureListContextValue,
} from "./context";
import FeatureFilter from "./filter";
import {filterFeatures} from "./hooks/usePaginatedFilteredFeatures";
import FeatureList from "./index";

vi.mock("../../helpers/announce-status", () => ({announceStatus: vi.fn()}));

const features = [
	{id: "a", properties: {name: "Cafe"}},
	{id: "b", properties: {name: "Castle"}},
	{id: "c", properties: {name: "Museum"}},
] as MapsightUiFeature[];

type TestState = {
	app: {listQuery: string; listQueryEpoch?: number};
};

function makeStore(listQuery = "") {
	return configureStore({
		reducer: {
			app: (
				current = {listQuery, listQueryEpoch: 0},
				action: {type: string; query?: string},
			) =>
				action.type === FILTER_LIST_QUERY
					? {
							...current,
							listQuery: action.query ?? "",
							listQueryEpoch: (current.listQueryEpoch ?? 0) + 1,
						}
					: current,
		},
		preloadedState: {
			app: {listQuery, listQueryEpoch: 0},
		} satisfies TestState,
	});
}

function renderFilter(store: ReturnType<typeof makeStore>) {
	function Context({children}: {children: ReactNode}) {
		const query = useSelector((state: TestState) => state.app.listQuery);
		const value = {
			state: {
				features,
				featureCount: filterFeatures(query, features).length,
			},
		} as FeatureListContextValue;
		return (
			<FeatureListContextProvider value={value}>
				{children}
			</FeatureListContextProvider>
		);
	}
	const wrapper = ({children}: {children: ReactNode}) => (
		<Provider store={store}>
			<Context>{children}</Context>
		</Provider>
	);
	return render(<FeatureFilter />, {wrapper});
}

describe("FeatureFilter", () => {
	beforeEach(() => {
		vi.useFakeTimers();
		vi.mocked(announceStatus).mockClear();
	});

	afterEach(() => {
		cleanup();
		vi.useRealTimers();
	});

	it("does not revert keystrokes when an earlier debounce commits to the store", () => {
		const store = makeStore();
		renderFilter(store);

		fireEvent.click(
			screen.getByRole("button", {name: "In Liste suchen …"}),
		);
		const input = screen.getByRole("searchbox");
		fireEvent.change(input, {target: {value: "a"}});
		act(() => {
			vi.advanceTimersByTime(200);
		});
		expect(store.getState().app.listQuery).toBe("a");

		fireEvent.change(input, {target: {value: "ab"}});
		expect(input).toHaveProperty("value", "ab");
		expect(store.getState().app.listQuery).toBe("a");
	});

	it("discards pending keystrokes when an external reset writes the same empty query", () => {
		const store = makeStore();
		renderFilter(store);

		fireEvent.click(
			screen.getByRole("button", {name: "In Liste suchen …"}),
		);
		const input = screen.getByRole("searchbox");
		fireEvent.change(input, {target: {value: "cafe"}});
		expect(input).toHaveProperty("value", "cafe");

		act(() => {
			store.dispatch(filterListQuery("") as never);
		});

		expect(input).toHaveProperty("value", "");
		act(() => {
			vi.advanceTimersByTime(200);
		});
		expect(store.getState().app.listQuery).toBe("");
	});

	it("applies an external store query that this field did not dispatch", () => {
		const store = makeStore("cafe");
		renderFilter(store);

		expect(screen.getByRole("searchbox")).toHaveProperty("value", "cafe");

		act(() => {
			store.dispatch(filterListQuery("") as never);
		});

		expect(screen.getByRole("searchbox")).toHaveProperty("value", "");
	});

	it("keeps a query that was set before the server markup is hydrated", () => {
		const serverState = {
			app: {listQuery: "", listQueryEpoch: 0},
		} satisfies TestState;
		const store = makeStore();
		const ui = (
			<Provider store={store} serverState={serverState}>
				<FeatureListContextProvider
					value={
						{
							state: {features, featureCount: 1},
						} as FeatureListContextValue
					}
				>
					<FeatureFilter />
				</FeatureListContextProvider>
			</Provider>
		);
		const container = document.createElement("div");
		document.body.append(container);
		container.innerHTML = renderToString(ui);
		store.dispatch(filterListQuery("castle") as never);

		const queries: string[] = [];
		store.subscribe(() => queries.push(store.getState().app.listQuery));
		render(ui, {container, hydrate: true});
		act(() => {
			vi.advanceTimersByTime(1000);
		});
		expect(screen.getByRole("searchbox")).toHaveProperty("value", "castle");
		expect(queries).toEqual([]);
	});

	it("clears the query at once and types with a delay", () => {
		const store = makeStore("cafe");
		renderFilter(store);
		const input = screen.getByRole("searchbox");
		fireEvent.change(input, {target: {value: ""}});
		expect(store.getState().app.listQuery).toBe("");
		fireEvent.change(input, {target: {value: "museum"}});
		expect(store.getState().app.listQuery).toBe("");
		act(() => {
			vi.advanceTimersByTime(200);
		});
		expect(store.getState().app.listQuery).toBe("museum");
	});

	it("announces the settled query's result count or empty text", () => {
		renderFilter(makeStore());
		act(() => {
			vi.advanceTimersByTime(1000);
		});
		expect(announceStatus).not.toHaveBeenCalled();
		fireEvent.click(
			screen.getByRole("button", {name: "In Liste suchen …"}),
		);
		const input = screen.getByRole("searchbox");
		fireEvent.change(input, {target: {value: "ca"}});
		act(() => {
			vi.advanceTimersByTime(200);
		});
		act(() => {
			vi.advanceTimersByTime(200);
		});
		fireEvent.change(input, {target: {value: "castle"}});
		act(() => {
			vi.advanceTimersByTime(200);
		});
		expect(announceStatus).not.toHaveBeenCalled();
		act(() => {
			vi.advanceTimersByTime(300);
		});
		expect(announceStatus).toHaveBeenCalledExactlyOnceWith(
			"1 von 3 Einträgen",
		);
		fireEvent.change(input, {target: {value: "missing"}});
		act(() => {
			vi.advanceTimersByTime(200);
		});
		act(() => {
			vi.advanceTimersByTime(300);
		});
		expect(announceStatus).toHaveBeenLastCalledWith("Keine Einträge");
	});

	it("announces external query changes, including queries with the same result count", () => {
		const store = makeStore();
		renderFilter(store);
		act(() => {
			store.dispatch(filterListQuery("castle") as never);
		});
		act(() => {
			vi.advanceTimersByTime(300);
		});
		act(() => {
			store.dispatch(filterListQuery("museum") as never);
		});
		act(() => {
			vi.advanceTimersByTime(300);
		});
		expect(announceStatus).toHaveBeenCalledTimes(2);
	});
});

describe("FeatureFilter with a search in the address", () => {
	let plugin: ViewPermalinkPlugin;

	function setup(url: string, listQuery: string) {
		window.history.replaceState(null, "", url);
		plugin = createViewPermalinkPlugin({
			listQueryParameter: "q",
			tagFilterParameter: "tags",
		});
		const tracking = vi.fn();
		const {store, serverState} = create(
			null,
			() => [],
			{
				featureSources: {
					places: {
						type: "noop",
						data: {type: "FeatureCollection", features: []},
					},
				},
				list: {featureSource: "places"},
			},
			{
				reHydratedState: {app: {listQuery}},
				renderer: vi.fn(),
				tracking,
				plugins: [["permalink", plugin]],
				uiState: {list: {filterControl: true}},
			},
		);
		const ui = (
			<Provider store={store!} serverState={serverState}>
				<FeatureList autoloadFeatureSource={false} />
			</Provider>
		);
		const container = document.createElement("div");
		document.body.append(container);
		container.innerHTML = renderToString(ui);
		expect(
			screen.getByRole("searchbox", {hidden: listQuery === ""}),
		).toHaveProperty("value", listQuery);
		render(ui, {container, hydrate: true});
		return {
			getQuery: () => store!.getState().app.listQuery,
			searches: () =>
				tracking.mock.calls.filter(
					([event]) => (event as {type: string}).type === "search",
				),
		};
	}

	const wait = () => act(() => void vi.advanceTimersByTime(1000));

	beforeEach(() => {
		vi.useFakeTimers();
	});

	afterEach(() => {
		plugin.destroy();
		cleanup();
		vi.useRealTimers();
		window.history.replaceState(null, "", "/");
	});

	it.each([
		["#q=park", "park"],
		["#q=", ""],
		["", "old"],
	])("starts a hydrated page with %j", (hash, query) => {
		const {getQuery, searches} = setup(`/page${hash}`, "old");
		wait();
		expect(screen.getByRole("searchbox")).toHaveProperty("value", query);
		expect(getQuery()).toBe(query);
		expect(searches()).toEqual([]);
		expect(window.location.hash).toBe(hash);
	});

	it("drops what was typed right before the address changes", () => {
		const {getQuery, searches} = setup("/page#tags=a:b", "");
		fireEvent.click(
			screen.getByRole("button", {name: "In Liste suchen …"}),
		);
		const input = screen.getByRole("searchbox");
		fireEvent.change(input, {target: {value: "cafe"}});
		window.history.replaceState(null, "", "/page#tags=a:c");
		act(() => {
			window.dispatchEvent(new PopStateEvent("popstate"));
		});
		expect(input).toHaveProperty("value", "");
		wait();
		expect(getQuery()).toBe("");
		expect(searches()).toEqual([]);
		expect(window.location.hash).toBe("#tags=a:c");

		fireEvent.change(input, {target: {value: "cafe"}});
		wait();
		expect(getQuery()).toBe("cafe");
		expect(searches()).toHaveLength(1);
	});
});
