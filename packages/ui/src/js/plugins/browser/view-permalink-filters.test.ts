import {fromLonLat} from "ol/proj";

import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {set} from "@mapsight/core/lib/base/actions";
import {setData, setError} from "@mapsight/core/lib/feature-sources/actions";
import {createFilteredFeatureSourceSelector} from "@mapsight/core/lib/feature-sources/selectors";
import {mergeFilterOptions} from "@mapsight/core/lib/filter/actions";
import {setLayerVisibility} from "@mapsight/core/lib/map/actions";
import type {MapController} from "@mapsight/core/lib/map/controller";

import type {MapsightConfig} from "../../config/schema";
import {create} from "../../index";
import {
	filterListQuery,
	hideTagAndTagGroup,
	setTagGroupVisible,
	setTagVisible,
} from "../../store/actions";
import type {CreateOptions} from "../../types";
import createOlProxyPlugin from "../common/ol-proxy";
import createLocalStoragePlugin from "./local-storage";
import createViewPermalinkPlugin, {
	type Options,
	type ViewPermalinkPlugin,
	decodeParameterValue,
	encodeFilterText,
	readAddressParameter,
} from "./view-permalink";
import {
	type TagChoice,
	formatTagChoices,
	formatTimeRange,
	parseTagChoices,
	parseTimeRange,
} from "./view-permalink-filters";

const choice = (
	group: string,
	tags: string[],
	other: Partial<TagChoice> = {},
): TagChoice => ({
	featureSourceId: "places",
	group,
	isGroupOn: false,
	tags,
	...other,
});

/** What arrives after a link was written, re-spelled by a router and read. */
const viaAddress = (text: string) => {
	const encoded = encodeFilterText(text)!;
	const respelled = new URLSearchParams(`tags=${encoded}`).toString();
	const direct = decodeParameterValue(encoded);
	expect(
		decodeParameterValue(readAddressParameter(`#${respelled}`, "tags")!),
	).toBe(direct);
	return direct!;
};

describe("tags as a text", () => {
	it("writes groups and tags readably and in a stable order", () => {
		const text = formatTagChoices(
			[choice("type", ["slow", "fast"]), choice("access", ["free"])],
			"places",
		);
		expect(text).toBe("access:free;type:fast,slow");
		expect(encodeFilterText(text)).toBe(text);
		expect(parseTagChoices(text, "places")).toEqual([
			choice("access", ["free"]),
			choice("type", ["fast", "slow"]),
		]);
	});

	it.each([
		"a,b",
		"8:00-12:00",
		"a;b",
		"24/7",
		"~",
		"~,",
		"*",
		"~*",
		"",
		" ",
		"Größe über 5 m",
		"50 %",
		"%2C",
		"%",
		"a+b",
		"a&b=c#d?e",
		"Kita (städtisch)",
		"Straße.",
		"\"'\\",
		"🛝 Spielplatz",
		"__proto__",
	])("keeps the name %j", (name) => {
		const choices = [
			choice(name, [name, "other"].sort()),
			choice("on", [name], {isGroupOn: true}),
			choice(name, [], {featureSourceId: name, isGroupOn: true}),
		];
		const text = viaAddress(formatTagChoices(choices, "places"));
		const parsed = parseTagChoices(text, "places");
		expect(parsed).toHaveLength(choices.length);
		expect(parsed).toEqual(expect.arrayContaining(choices));
	});

	it("does not end a link with a character that programs cut off", () => {
		for (const tag of ["Kita (städtisch)", "Str.", "wow!", "a_", "*"]) {
			const text = formatTagChoices([choice("type", [tag])], "places");
			expect(encodeFilterText(text)).toMatch(/[A-Za-z0-9]$/);
		}
		expect(encodeFilterText("type:")).toBe("type%3A");
	});

	it("names the source of a group only if it is not the default one", () => {
		const choices = [
			choice("type", ["a"]),
			choice("type", ["b"], {featureSourceId: "events"}),
		];
		const text = formatTagChoices(choices, "places");
		expect(text).toBe("events/type:b;type:a");
		expect(parseTagChoices(text, "places")).toEqual([
			choices[1],
			choices[0],
		]);
		expect(parseTagChoices("type:a")).toBeNull();
	});

	it("is lenient with handwritten links and rejects texts without a group", () => {
		expect(parseTagChoices("type:a;;b;type:c,a", "places")).toEqual([
			choice("type", ["a", "c"]),
		]);
		expect(parseTagChoices("", "places")).toEqual([]);
		expect(parseTagChoices("a,b", "places")).toBeNull();
	});

	it("does not represent invalid Unicode or texts that are too long", () => {
		expect(encodeFilterText("\uD800")).toBeNull();
		expect(encodeFilterText("ü".repeat(4096 / 6))).not.toBeNull();
		expect(encodeFilterText("ü".repeat(4096 / 6 + 1))).toBeNull();
	});
});

describe("time ranges as a text", () => {
	it.each([
		// whole days, as the native date fields submit them
		[
			"2026-07-01T00:00:00.000Z",
			"2026-07-31T23:59:59.999Z",
			"2026-07-01/2026-07-31",
		],
		["2026-07-01T00:00:00.000Z", null, "2026-07-01/"],
		[null, "2026-07-31T23:59:59.999Z", "/2026-07-31"],
		// the older date fields submit midnight for both
		[
			"2026-07-01T00:00:00.000Z",
			"2026-07-31T00:00:00.000Z",
			"2026-07-01/2026-07-31T00:00:00.000Z",
		],
		[null, null, ""],
	])("round-trips %s to %s", (fromDate, toDate, text) => {
		expect(formatTimeRange(fromDate, toDate)).toBe(text);
		expect(parseTimeRange(viaAddress(text))).toEqual({fromDate, toDate});
	});

	it("reads offsets, also with a plus sign that arrives as a space", () => {
		const expected = {
			fromDate: "2026-07-01T18:00:00.000Z",
			toDate: "2026-07-01T20:30:00.000Z",
		};
		const text = "2026-07-01T20:00+02:00/2026-07-01T22:30:00+02:00";
		expect(parseTimeRange(text)).toEqual(expected);
		expect(parseTimeRange(decodeParameterValue(text)!)).toEqual(expected);
	});

	it.each([
		"2026-07-01",
		"2026-02-30/",
		"2026-13-01/",
		"tomorrow/",
		"2026-07-01T10:00/",
		"2026-07-01/2026-07-02/2026-07-03",
		// days that do not exist
		"2026-02-30T10:00Z/",
		"/2026-06-31T00:00:00+02:00",
		"2026-13-01T10:00Z/",
		// years that cannot be written back
		"9999-12-31T23:59-02:00/",
		"0000-01-01T00:00+02:00/",
		// the end before the start
		"2026-07-02/2026-07-01",
		"2026-07-01T10:00Z/2026-07-01T11:59+02:00",
	])("ignores %s", (text) => {
		expect(parseTimeRange(text)).toBeNull();
	});

	it.each([
		"2028-02-29/2028-02-29",
		"2026-07-01T10:00:00.000Z/2026-07-01T10:00:00.000Z",
		"0000-01-01/9999-12-31",
	])("accepts %s", (text) => {
		const range = parseTimeRange(text)!;
		expect(formatTimeRange(range.fromDate, range.toDate)).toBe(text);
	});

	it("does not represent dates that a link would ignore", () => {
		expect(formatTimeRange("someday", null)).toBeNull();
		expect(
			formatTimeRange(
				"2026-07-02T00:00:00.000Z",
				"2026-07-01T23:59:59.999Z",
			),
		).toBeNull();
	});
});

// ---------------------------------------------------------------------------
// Integration with a real store
// ---------------------------------------------------------------------------

const DEBOUNCE = 250;

const place = (id: string, tagGroups: Record<string, string[]>) => ({
	type: "Feature" as const,
	id,
	geometry: {type: "Point" as const, coordinates: [10, 52]},
	properties: {
		id,
		tagGroups: Object.fromEntries(
			Object.entries(tagGroups).map(([group, tags]) => [group, {tags}]),
		),
	},
});

const places = [
	place("a", {type: ["fast"], access: ["free"]}),
	place("b", {type: ["slow"]}),
	place("c", {type: ["slow"], access: ["free"]}),
];
const collection = (features = places) => ({
	type: "FeatureCollection" as const,
	features,
});

const instances: ViewPermalinkPlugin[] = [];

type State = {
	app: {listQuery?: string};
	tagFilter: Record<string, unknown>;
	timeFilter: {options?: {fromDate?: string; toDate?: string}};
};

const STORAGE_KEY = "mapsight-test-permalink-filters";
const browserStorage = () => Reflect.get(window, "localStorage");

function setup({
	url = "/page",
	options = {tagFilterParameter: "tags"},
	storage,
	config = {},
	data = collection(),
	createOptions = {},
}: {
	url?: string;
	options?: Options;
	/** Adds the plugin that stores the filters, before or after the permalink. */
	storage?: "before" | "after";
	config?: Record<string, unknown>;
	/** `null` for a source that is not loaded yet. */
	data?: ReturnType<typeof collection> | null;
	createOptions?: CreateOptions;
} = {}) {
	window.history.replaceState(null, "", url);
	const plugin = createViewPermalinkPlugin({
		debounceMs: DEBOUNCE,
		...options,
	});
	instances.push(plugin);
	const plugins: CreateOptions["plugins"] = [
		["olProxy", createOlProxyPlugin()],
		["permalink", plugin],
	];
	if (storage) {
		plugins.splice(storage === "before" ? 0 : 2, 0, [
			"localStorage",
			createLocalStoragePlugin({
				localStorageKey: STORAGE_KEY,
				localStoragePaths: [
					["tagFilter"],
					["app", "listQuery"],
					["timeFilter", "options"],
				],
			}),
		]);
	}
	const context = create(
		null,
		vi.fn(() => undefined),
		{
			map: {
				view: {center: fromLonLat([10, 52]), zoom: 8},
				layers: {
					poi: {
						type: "TileLayer",
						metaData: {visibleInLayerSwitcher: true},
						options: {
							visible: true,
							source: {type: "OsmSource", options: {}},
						},
					},
				},
			},
			featureSources: {
				places: {
					type: "noop",
					filters: ["tagFilter"],
					...(data && {data}),
				},
			},
			...config,
		} as unknown as Partial<MapsightConfig>,
		{
			renderer: vi.fn(),
			validateConfig: false,
			tracking: false,
			plugins,
			uiState: {tagSwitcher: {show: true, featureSourceId: "places"}},
			...createOptions,
		},
	);
	const store = context.store!;
	const selectPlaces = createFilteredFeatureSourceSelector(
		"featureSources",
		"places",
	);
	const getState = () => store.getState() as unknown as State;
	return {
		context,
		store,
		plugin,
		getState,
		view: (store.getController("map") as MapController).getMap()!.getView(),
		shown: () =>
			selectPlaces(store.getState())?.data?.features?.map(({id}) => id),
		chosen: () => getState().tagFilter.visibleTags,
		toggle: (group: string, tag: string, visible = true) =>
			store.dispatch(setTagVisible("places", group, tag, visible)),
	};
}

const settle = () => vi.advanceTimersByTime(1000);
const parameter = (name: string, address = window.location.hash) =>
	readAddressParameter(address, name);

/** Like a click on a link, or a step in the history. */
function goTo(url: string) {
	window.history.replaceState(null, "", url);
	window.dispatchEvent(new PopStateEvent("popstate", {state: null}));
	window.dispatchEvent(new Event("hashchange"));
}

beforeEach(() => {
	vi.useFakeTimers();
});

afterEach(() => {
	for (const plugin of instances.splice(0)) {
		plugin.destroy();
	}
	vi.useRealTimers();
	vi.restoreAllMocks();
	browserStorage().clear();
	window.history.replaceState(null, "", "/");
});

describe("tags in the address", () => {
	it("are off by default", () => {
		const s = setup({url: "/page#tags=type:fast", options: {}});
		expect(s.shown()).toEqual(["a", "b", "c"]);
		s.toggle("type", "slow");
		settle();
		expect(window.location.hash).toBe("#tags=type:fast");
	});

	it("are written with replaceState after the delay and removed with the filter", () => {
		const s = setup({url: "/page?x=1#other=1"});
		const replace = vi.spyOn(window.history, "replaceState");
		const push = vi.spyOn(window.history, "pushState");
		s.toggle("type", "slow");
		s.toggle("type", "fast");
		s.toggle("access", "free");
		vi.advanceTimersByTime(DEBOUNCE - 1);
		expect(replace).not.toHaveBeenCalled();
		settle();
		expect(replace).toHaveBeenCalledTimes(1);
		expect(push).not.toHaveBeenCalled();
		expect(window.location.search).toBe("?x=1");
		expect(window.location.hash).toBe(
			"#other=1&map=8/52/10&layers=poi&tags=access:free;type:fast,slow",
		);

		s.store.dispatch(hideTagAndTagGroup());
		settle();
		expect(window.location.hash).toBe("#other=1&map=8/52/10&layers=poi");
	});

	it("stay out of the address while only the map changes", () => {
		const s = setup();
		s.view.setZoom(9);
		settle();
		expect(window.location.hash).toBe("#map=9/52/10&layers=poi");
	});

	it("come with the next change of the map if an anchor removed them", () => {
		const s = setup({url: "/page#tags=type:slow"});
		goTo("/page#content");
		expect(s.shown()).toEqual(["b", "c"]);
		s.view.setZoom(9);
		settle();
		expect(parameter("tags")).toBe("type:slow");
	});

	it("filter the map from the start without a write", () => {
		const replace = vi.spyOn(window.history, "replaceState");
		const s = setup({url: "/page#tags=type:slow;access:free"});
		expect(s.shown()).toEqual(["c"]);
		settle();
		expect(replace).toHaveBeenCalledTimes(1); // only the test's own setup
	});

	it("restore a group that is switched on", () => {
		const s = setup({url: "/page#tags=access:*"});
		expect(s.shown()).toEqual(["a", "c"]);
		s.store.dispatch(setTagGroupVisible("places", "type", true));
		settle();
		expect(parameter("tags")).toBe("type:%2A");
	});

	it("replace the start state, which an address leaves out", () => {
		const config = {
			tagFilter: {visibleTags: {places: {type: {fast: true}}}},
		};
		const s = setup({config});
		expect(s.shown()).toEqual(["a"]);
		s.view.setZoom(9);
		settle();
		expect(parameter("tags")).toBeNull();

		s.toggle("type", "fast", false);
		settle();
		expect(parameter("tags")).toBe("");
		s.toggle("type", "fast");
		settle();
		expect(parameter("tags")).toBeNull();

		expect(setup({config, url: "/page#tags="}).shown()).toHaveLength(3);
		expect(setup({config, url: "/page#tags=type:slow"}).shown()).toEqual([
			"b",
			"c",
		]);
	});

	it.each(["type", "%E0%A4%A", "a".repeat(5000)])(
		"are ignored if malformed (%#)",
		(value) => {
			const s = setup({
				url: `/page#tags=${value}`,
				config: {
					tagFilter: {visibleTags: {places: {type: {fast: true}}}},
				},
			});
			expect(s.shown()).toEqual(["a"]);
		},
	);

	it("keep the last value that fits into the limit", () => {
		const s = setup();
		s.toggle("type", "slow");
		settle();
		s.toggle("type", "x".repeat(4100));
		s.view.setZoom(9);
		settle();
		expect(parameter("map")).toBe("9/52/10");
		expect(parameter("tags")).toBe("type:slow");
		s.toggle("type", "x".repeat(4100), false);
		s.toggle("type", "fast");
		settle();
		expect(parameter("tags")).toBe("type:fast,slow");
	});

	it("work in the query string and keep the hash", () => {
		const options: Options = {
			tagFilterParameter: "tags",
			location: "search",
		};
		const s = setup({
			url: "/page?id=5&tags=type:fast#content",
			options,
		});
		expect(s.shown()).toEqual(["a"]);
		s.toggle("type", "slow");
		settle();
		expect(window.location.search).toBe(
			"?id=5&tags=type:fast,slow&map=8/52/10&layers=poi",
		);
		expect(window.location.hash).toBe("#content");
		goTo("/page?id=5#content");
		expect(s.shown()).toHaveLength(3);
	});

	it("understand a router that writes later and spells the address its own way", () => {
		let search = "";
		const s = setup({
			options: {
				tagFilterParameter: "tags",
				location: "search",
				adapter: {
					read: () => search,
					write: (_next, commit) => {
						setTimeout(
							() =>
								commit((latest) => {
									search = `?${new URLSearchParams(latest).toString()}`;
								}),
							20,
						);
					},
				},
			},
		});
		s.toggle("type", "fast");
		s.toggle("access", "free");
		settle();
		expect(search).toContain("tags=access%3Afree%3Btype%3Afast");
		const before = s.getState().tagFilter;
		window.dispatchEvent(new PopStateEvent("popstate"));
		expect(s.getState().tagFilter).toBe(before);
	});

	it("are kept apart for several instances on a page", () => {
		const url = "/page#a=type:fast&b=type:slow";
		const [first, second] = ["a", "b"].map((tagFilterParameter) =>
			setup({
				url,
				options: {
					tagFilterParameter,
					viewParameter: false,
					layersParameter: false,
				},
			}),
		) as [ReturnType<typeof setup>, ReturnType<typeof setup>];
		expect(first.shown()).toEqual(["a"]);
		expect(second.shown()).toEqual(["b", "c"]);

		first.toggle("access", "free");
		second.toggle("type", "slow", false);
		settle();
		expect(window.location.hash).toBe("#a=access:free;type:fast");
		expect(second.shown()).toHaveLength(3);

		goTo("/page#b=type:fast");
		expect(first.shown()).toHaveLength(3);
		expect(second.shown()).toEqual(["a"]);
	});

	it("survive a router that reports the write of another instance", () => {
		let search = "?id=4";
		const [first, second] = ["a", "b"].map((listQueryParameter) =>
			setup({
				options: {
					listQueryParameter,
					viewParameter: false,
					layersParameter: false,
					location: "search",
					adapter: {
						read: () => search,
						write: (next) => {
							search = next;
							window.dispatchEvent(new PopStateEvent("popstate"));
						},
					},
				},
			}),
		) as [ReturnType<typeof setup>, ReturnType<typeof setup>];
		first.store.dispatch(filterListQuery("park") as never);
		second.store.dispatch(filterListQuery("cafe") as never);
		settle();
		expect(search).toBe("?id=4&a=park&b=cafe");
		expect(second.getState().app.listQuery).toBe("cafe");

		search = "?id=4";
		window.dispatchEvent(new PopStateEvent("popstate"));
		expect(first.getState().app.listQuery).toBe("");
		expect(second.getState().app.listQuery).toBe("");
	});

	it("are no longer written after destroy", () => {
		const s = setup();
		s.plugin.destroy();
		s.toggle("type", "slow");
		settle();
		expect(window.location.hash).toBe("");
	});

	it("stay out of the hydration snapshot", () => {
		const s = setup({
			url: "/page#tags=type:slow",
			createOptions: {
				uiState: {tagSwitcher: {show: true, featureSourceId: "places"}},
				reHydratedState: {app: {}},
			},
		});
		expect(
			(s.context.serverState as unknown as State).tagFilter,
		).not.toHaveProperty("visibleTags");
		expect(s.shown()).toEqual(["b", "c"]);
	});
});

describe("unknown tags in a link", () => {
	it("are ignored if the features are there", () => {
		const s = setup({
			url: "/page#tags=type:slow,gone;gone:x;constructor:*;nowhere/type:x",
		});
		expect(s.chosen()).toEqual({places: {type: {slow: true}}});
		expect(s.shown()).toEqual(["b", "c"]);
		expect(setup({url: "/page#tags=type:gone"}).shown()).toHaveLength(3);
	});

	it("are ignored once the features arrive", () => {
		const s = setup({
			url: "/page#tags=type:slow,gone;gone:x;constructor:*",
			data: null,
		});
		expect(s.chosen()).toEqual({
			places: {type: {slow: true, gone: true}, gone: {x: true}},
		});
		s.store.dispatch(
			setData("featureSources", "places", collection()) as never,
		);
		expect(s.chosen()).toEqual({places: {type: {slow: true}}});
		expect(s.getState().tagFilter.visibleTagGroups).toEqual({});
		expect(s.shown()).toEqual(["b", "c"]);

		// Features come and go. The link still works for the next visitor.
		settle();
		expect(window.location.hash).toBe(
			"#tags=type:slow,gone;gone:x;constructor:*",
		);
		s.view.setZoom(9);
		settle();
		expect(parameter("tags")).toBe("type:slow");
	});

	it("wait for a source that is empty at first", () => {
		const s = setup({
			url: "/page#tags=type:slow",
			data: collection([]),
		});
		s.store.dispatch(
			setData("featureSources", "places", collection()) as never,
		);
		expect(s.shown()).toEqual(["b", "c"]);
	});

	it("do not undo what the visitor chose in the meantime", () => {
		const s = setup({url: "/page#tags=type:slow,gone", data: null});
		s.toggle("type", "slow", false);
		s.toggle("access", "free");
		s.store.dispatch(
			setData("featureSources", "places", collection()) as never,
		);
		expect(s.shown()).toEqual(["a", "c"]);
		settle();
		expect(parameter("tags")).toBe("access:free");
	});

	it("wait for all members of a combined source", () => {
		const s = setup({
			url: "/page#tags=type:slow,gone",
			config: {
				featureSources: {
					places: {
						type: "combined",
						featureSourceNames: ["one", "two"],
						filters: ["tagFilter"],
					},
					one: {type: "noop", data: collection([places[0]!])},
					two: {type: "xhr-json", url: "/two.json"},
				},
			},
		});
		settle();
		expect(s.chosen()).toEqual({
			places: {type: {slow: true, gone: true}},
		});
		s.store.dispatch(
			setData("featureSources", "two", collection([places[1]!])) as never,
		);
		expect(s.chosen()).toEqual({places: {type: {slow: true}}});
		settle();
		expect(s.shown()).toEqual(["b"]);
	});

	describe("with combined sources", () => {
		const slow = collection([places[1]!]);
		const chosen = {places: {type: {slow: true, gone: true}}};
		const combined = (featureSourceNames: string[]) => ({
			type: "combined",
			featureSourceNames,
			filters: ["tagFilter"],
		});
		const setupSources = (
			featureSources: Record<string, unknown>,
			tags = "type:slow,gone",
		) =>
			setup({
				url: `/page#tags=${tags}`,
				config: {
					featureSources: {
						one: {type: "noop", data: collection([places[0]!])},
						...featureSources,
					},
				},
			});

		it("waits for the members of members", () => {
			const s = setupSources({
				places: combined(["inner"]),
				inner: combined(["one", "two"]),
				two: {type: "xhr-json", url: "/two.json"},
			});
			settle();
			expect(s.chosen()).toEqual(chosen);
			s.store.dispatch(setData("featureSources", "two", slow) as never);
			settle();
			expect(s.chosen()).toEqual({places: {type: {slow: true}}});
			expect(s.shown()).toEqual(["b"]);
		});

		it("does not wait for a member that failed or has no features", () => {
			const s = setupSources({
				places: combined(["one", "empty", "two"]),
				empty: {type: "noop", data: collection([])},
				two: {type: "xhr-json", url: "/two.json"},
			});
			settle();
			expect(s.chosen()).toEqual(chosen);
			s.store.dispatch(
				setError("featureSources", "two", "offline") as never,
			);
			expect(s.chosen()).toEqual({});
			expect(s.shown()).toEqual(["a"]);
		});

		it("waits for a member that is added later", () => {
			const s = setupSources({places: combined(["one", "two"])});
			settle();
			expect(s.chosen()).toEqual(chosen);
			s.store.dispatch(
				set(["featureSources", "two"], {type: "noop", data: slow}),
			);
			expect(s.chosen()).toEqual({places: {type: {slow: true}}});
		});

		it("copes with sources that contain each other", () => {
			const s = setupSources(
				{
					places: combined(["inner", "one", "places"]),
					inner: combined(["places", "one"]),
				},
				"type:fast,gone",
			);
			expect(s.chosen()).toEqual({places: {type: {fast: true}}});
		});
	});

	it("cannot change the prototype of objects", () => {
		setup({
			url: "/page#tags=__proto__/polluted:x;__proto__:polluted;places/__proto__:*",
			data: null,
		});
		expect(({} as Record<string, unknown>).polluted).toBeUndefined();
	});
});

describe("following the address", () => {
	it("applies links, and Back and Forward in both directions", () => {
		const s = setup();
		goTo("/page#tags=type:fast");
		expect(s.shown()).toEqual(["a"]);
		goTo("/page");
		expect(s.shown()).toHaveLength(3);
		goTo("/page#map=9/50/9&layers=poi&tags=type:slow");
		expect(s.shown()).toEqual(["b", "c"]);
		goTo("/page#map=9/50/9&layers=poi");
		expect(s.shown()).toHaveLength(3);
		settle();
		expect(window.location.hash).toBe("#map=9/50/9&layers=poi");
	});

	it("returns to the start state if the address names no filter", () => {
		const s = setup({
			url: "/page#tags=type:slow&q=b&time=2026-07-01/",
			options: {
				tagFilterParameter: "tags",
				listQueryParameter: "q",
				timeFilterParameter: "time",
			},
			config: {
				tagFilter: {visibleTags: {places: {type: {fast: true}}}},
				timeFilter: {
					options: {fromDate: "2026-01-01T00:00:00.000Z"},
				},
			},
		});
		expect(s.shown()).toEqual(["b", "c"]);
		goTo("/page#map=9/50/9");
		expect(s.shown()).toEqual(["a"]);
		expect(s.getState().app.listQuery).toBe("");
		expect(s.getState().timeFilter.options).toMatchObject({
			fromDate: "2026-01-01T00:00:00.000Z",
		});
	});

	it.each(["#tags=type", "#tags=%ZZ", `#tags=type:${"x".repeat(5000)}`])(
		"returns to the start state if a value is broken or too long (%#)",
		(hash) => {
			const s = setup({
				url: "/page#tags=type:slow",
				config: {
					tagFilter: {visibleTags: {places: {type: {fast: true}}}},
				},
			});
			goTo(`/page${hash}`);
			expect(s.shown()).toEqual(["a"]);
			settle();
			expect(window.location.hash).toBe(hash);
		},
	);

	it("returns to a start state that is too long for an address", () => {
		const long = "x".repeat(5000);
		const s = setup({
			url: "/page#q=park",
			options: {listQueryParameter: "q"},
			createOptions: {uiState: {listQuery: long}},
		});
		goTo("/page");
		expect(s.getState().app.listQuery).toBe(long);

		s.store.dispatch(filterListQuery("elm") as never);
		settle();
		expect(parameter("q")).toBe("elm");
		s.store.dispatch(filterListQuery(long) as never);
		settle();
		expect(parameter("q")).toBeNull();
	});

	it.each(["#content", "#", "#tags"])(
		"keeps the filter when a visitor follows an anchor (%s)",
		(hash) => {
			const s = setup({url: "/page#tags=type:slow"});
			goTo(`/page${hash}`);
			expect(s.shown()).toEqual(["b", "c"]);
			settle();
			expect(window.location.href.endsWith(hash)).toBe(true);
			goTo("/page#tags=type:slow");
			expect(s.shown()).toEqual(["b", "c"]);
		},
	);

	it("starts with the start state at an anchor called like a parameter", () => {
		const s = setup({
			url: "/page#tags",
			config: {
				tagFilter: {visibleTags: {places: {type: {fast: true}}}},
			},
		});
		expect(s.shown()).toEqual(["a"]);
	});

	it("knows an anchor from the address of an adapter", () => {
		let hash = "#tags=type:slow";
		const s = setup({
			// Not the address that counts here.
			url: "/page#",
			options: {
				tagFilterParameter: "tags",
				adapter: {read: () => hash, write: vi.fn()},
			},
		});
		const follow = (next: string) => {
			hash = next;
			window.dispatchEvent(new PopStateEvent("popstate"));
			return s.shown();
		};
		expect(follow("#")).toEqual(["b", "c"]);
		expect(follow("#tags")).toEqual(["b", "c"]);
		expect(follow("")).toHaveLength(3);
	});

	it("drops a pending write when the address changes", () => {
		const s = setup();
		s.toggle("type", "slow");
		goTo("/page#tags=type:fast");
		settle();
		expect(s.shown()).toEqual(["a"]);
		expect(window.location.hash).toBe("#tags=type:fast");
	});

	it("does not follow when disabled", () => {
		const s = setup({
			options: {tagFilterParameter: "tags", followAddressChanges: false},
		});
		goTo("/page#tags=type:fast");
		expect(s.shown()).toHaveLength(3);
	});
});

describe("the list search in the address", () => {
	const options: Options = {listQueryParameter: "q"};

	it("is written, restored and removed", () => {
		const s = setup({options});
		s.store.dispatch(filterListQuery("Café & Bar, 50 % ") as never);
		settle();
		expect(parameter("q")).toBe("Caf%C3%A9%20%26%20Bar,%2050%20%25");
		const {hash} = window.location;
		expect(setup({options, url: `/page${hash}`}).getState().app).toEqual(
			expect.objectContaining({listQuery: "Café & Bar, 50 %"}),
		);

		s.store.dispatch(filterListQuery("") as never);
		settle();
		expect(parameter("q")).toBeNull();
	});

	it("has no spaces around it", () => {
		const s = setup({
			options,
			url: "/page#q=%20pond%20",
			createOptions: {uiState: {listQuery: "park"}},
		});
		expect(s.getState().app.listQuery).toBe("pond");
		goTo("/page#q=%20%20");
		expect(s.getState().app.listQuery).toBe("");
	});

	it("does not count as a search of the visitor", () => {
		const tracking = vi.fn();
		const s = setup({
			options,
			url: "/page#q=park",
			createOptions: {tracking},
		});
		expect(s.getState().app.listQuery).toBe("park");
		expect(tracking).not.toHaveBeenCalled();
	});
});

describe("the time filter in the address", () => {
	const options: Options = {timeFilterParameter: "time"};

	it("is written, restored and removed", () => {
		const s = setup({options});
		const range = {
			fromDate: "2026-07-01T00:00:00.000Z",
			toDate: "2026-07-31T23:59:59.999Z",
		};
		s.store.dispatch(mergeFilterOptions("timeFilter", range));
		settle();
		expect(parameter("time")).toBe("2026-07-01/2026-07-31");
		const {hash} = window.location;
		expect(
			setup({options, url: `/page${hash}`}).getState().timeFilter.options,
		).toEqual(range);

		s.store.dispatch(
			mergeFilterOptions("timeFilter", {fromDate: null, toDate: null}),
		);
		settle();
		expect(parameter("time")).toBeNull();
	});

	it("keeps other options of the filter", () => {
		const s = setup({
			options,
			url: "/page#time=/2026-07-31",
			config: {timeFilter: {options: {allowEmpty: true}}},
		});
		expect(s.getState().timeFilter.options).toEqual({
			allowEmpty: true,
			fromDate: null,
			toDate: "2026-07-31T23:59:59.999Z",
		});
	});

	it("leaves the parameter alone if the state holds no valid date", () => {
		const s = setup({options, url: "/page#time=2026-07-01/"});
		s.store.dispatch(set(["timeFilter", "options", "fromDate"], "soon"));
		s.store.dispatch(setLayerVisibility("map", "poi", false));
		settle();
		expect(window.location.hash).toBe(
			"#time=2026-07-01/&map=8/52/10&layers=",
		);
	});
});

describe("filters that the browser has stored", () => {
	const options: Options = {
		tagFilterParameter: "tags",
		listQueryParameter: "q",
		timeFilterParameter: "time",
	};
	const LINK = "#tags=type:slow&q=park&time=2026-05-01/2026-05-31";
	const filters = (type: string, listQuery: string, fromDate: string) => ({
		tagFilter: {visibleTags: {places: {type: {[type]: true}}}},
		app: {listQuery},
		timeFilter: {options: {fromDate: `${fromDate}T00:00:00.000Z`}},
	});
	const cases = (["before", "after"] as const).flatMap((storage) =>
		[true, false].map((isHydrated) => ({storage, isHydrated})),
	);

	function setupStored(
		url: string,
		{storage, isHydrated}: (typeof cases)[number],
	) {
		browserStorage().setItem(
			STORAGE_KEY,
			JSON.stringify(filters("fast", "stored", "2026-03-01")),
		);
		const server = filters("server", "server", "2026-01-01");
		const {tagFilter, timeFilter, app} = server;
		const s = setup({
			url,
			options,
			storage,
			config: isHydrated ? {} : {tagFilter, timeFilter},
			createOptions: isHydrated
				? {reHydratedState: server}
				: {
						uiState: {
							tagSwitcher: {featureSourceId: "places"},
							...app,
						},
					},
		});
		return {
			...s,
			state: () => {
				const {app, timeFilter} = s.getState();
				const {type} = (
					s.chosen() as {places: {type: Record<string, boolean>}}
				).places;
				return [
					Object.keys(type).filter((tag) => type[tag]),
					app.listQuery,
					timeFilter.options?.fromDate?.slice(0, 10),
				];
			},
		};
	}

	it.each(cases)(
		"give way to a link (storage $storage, hydrated: $isHydrated)",
		(options) => {
			const s = setupStored(`/page${LINK}`, options);
			// The map can move before the page is rendered.
			s.view.setZoom(9);
			settle();
			s.context.render!({});
			s.context.render!({});
			settle();
			expect(s.state()).toEqual([["slow"], "park", "2026-05-01"]);
			expect(window.location.hash).toBe(`${LINK}&map=9/52/10&layers=poi`);
		},
	);

	it.each(cases)(
		"get into the address, so that a shared link has them (storage $storage, hydrated: $isHydrated)",
		(options) => {
			const STORED = "&tags=type:fast,server&q=stored&time=2026-03-01/";
			const s = setupStored("/page", options);
			settle();
			s.context.render!({});
			settle();
			expect(s.state()).toEqual([
				["server", "fast"],
				"stored",
				"2026-03-01",
			]);
			expect(decodeURIComponent(window.location.hash)).toBe(
				`#map=8/52/10&layers=poi${STORED}`,
			);

			goTo(`/page${LINK}`);
			expect(s.state()).toEqual([["slow"], "park", "2026-05-01"]);
			goTo("/page#id=4");
			expect(s.state()).toEqual([
				["server", "fast"],
				"stored",
				"2026-03-01",
			]);
			settle();
			expect(decodeURIComponent(window.location.hash)).toBe(
				`#id=4&map=8/52/10&layers=poi${STORED}`,
			);

			s.toggle("type", "server", false);
			settle();
			expect(parameter("tags")).toBe("type:fast");
			s.toggle("type", "fast", false);
			settle();
			// Without a value, Back would bring the stored choice back.
			expect(parameter("tags")).toBe("");
		},
	);

	it("stay in the address after a reload", () => {
		const options: Options = {tagFilterParameter: "tags"};
		const first = setup({storage: "after", options});
		first.toggle("type", "fast");
		settle();
		first.plugin.destroy();
		const url = `/page${window.location.hash}`;
		expect(parameter("tags")).toBe("type:fast");

		const second = setup({url, storage: "after", options});
		second.view.setZoom(9);
		settle();
		expect(parameter("tags")).toBe("type:fast");
		second.toggle("type", "fast", false);
		settle();
		expect(parameter("tags")).toBe("");
	});

	it("are not added again and again if a router removes them", () => {
		browserStorage().setItem(STORAGE_KEY, '{"app":{"listQuery":"stored"}}');
		let search = "?id=4";
		const write = vi.fn((next: string) => {
			search = next;
			setTimeout(() => {
				search = "?id=4";
				window.dispatchEvent(new PopStateEvent("popstate"));
			}, 20);
		});
		const s = setup({
			storage: "after",
			options: {
				listQueryParameter: "q",
				location: "search",
				adapter: {read: () => search, write},
			},
		});
		for (let i = 0; i < 5; i++) {
			settle();
		}
		expect(write).toHaveBeenCalledOnce();
		expect(s.getState().app.listQuery).toBe("stored");
	});

	it("replace an invalid value in the address", () => {
		setupStored("/page#q=%ZZ", cases[0]!);
		settle();
		expect(parameter("q")).toBe("stored");
	});

	it("leave a plain anchor alone until something changes", () => {
		const s = setupStored("/page#content", cases[0]!);
		settle();
		expect(window.location.hash).toBe("#content");
		s.view.setZoom(9);
		settle();
		expect(parameter("q")).toBe("stored");
	});

	it("do not make the storage plugin copy the features", () => {
		browserStorage().setItem(
			STORAGE_KEY,
			JSON.stringify(filters("fast", "stored", "2026-03-01")),
		);
		const {context} = setup({storage: "after"});
		expect(context.filtersBeforeRestore).toEqual({app: {listQuery: ""}});
		browserStorage().removeItem(STORAGE_KEY);
		expect(
			setup({storage: "after"}).context.filtersBeforeRestore,
		).toBeUndefined();
	});

	it("are restored in the order of the plugins", () => {
		const createStoragePlugin = (name: string, value: string) => {
			const localStorageKey = `${STORAGE_KEY}-${name}`;
			browserStorage().setItem(
				localStorageKey,
				JSON.stringify({timeFilter: {options: {[name]: value}}}),
			);
			return createLocalStoragePlugin({
				localStorageKey,
				localStoragePaths: [["timeFilter", "options", name]],
			});
		};
		const s = setup({
			createOptions: {
				reHydratedState: {app: {}},
				plugins: [
					["from", createStoragePlugin("fromDate", "2026-04-01")],
					[
						"host",
						{
							afterRender: ({store}) => {
								store?.dispatch(
									mergeFilterOptions("timeFilter", {
										toDate: "2026-05-01",
									}),
								);
							},
						},
					],
					["to", createStoragePlugin("toDate", "2026-04-02")],
				],
			},
		});
		s.context.render!({});
		expect(s.getState().timeFilter.options).toMatchObject({
			fromDate: "2026-04-01",
			toDate: "2026-04-02",
		});
	});

	it("are still restored if the address leaves them alone", () => {
		browserStorage().setItem(
			STORAGE_KEY,
			JSON.stringify(filters("fast", "stored", "2026-03-01")),
		);
		const s = setup({
			storage: "after",
			options: {tagFilterParameter: "tags"},
			createOptions: {reHydratedState: {app: {}}},
		});
		s.context.render!({});
		expect(s.getState().timeFilter.options?.fromDate).toMatch(
			/^2026-03-01/,
		);
	});
});
