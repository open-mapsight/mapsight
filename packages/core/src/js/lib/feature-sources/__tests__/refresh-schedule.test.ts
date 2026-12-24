import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {createMapsightStore} from "@/index";
import {merge} from "@/lib/base/actions";
import {
	addFeature,
	load,
	loadFailure,
	loadSuccess,
	pauseRefreshUntilNextLoad,
	removeFeatureSource,
	resumeRefresh,
	setData,
	suspendRefresh,
	undo,
} from "@/lib/feature-sources/actions";
import type {FeatureSourceCacheEntry} from "@/lib/feature-sources/cache/types";
import {FeatureSourcesController} from "@/lib/feature-sources/controller";
import type {
	FeatureSourceData,
	FeatureSourceState,
	FeatureSourcesState,
} from "@/lib/feature-sources/types";

const controllerName = "featureSources";
const sourceId = "places";
const START = new Date("2026-05-04T12:00:00Z");

type Answer = {
	status?: number;
	headers?: Record<string, string>;
	/** Time until the answer arrives. */
	latency?: number;
	/** The connection breaks instead. */
	isOffline?: boolean;
};

const collection = (id: string): FeatureSourceData => ({
	type: "FeatureCollection",
	features: [
		{
			id,
			type: "Feature",
			properties: {},
			geometry: {type: "Point", coordinates: [10, 52]},
		},
	],
});

/** A server whose answers the test can change while the source refreshes. */
function stubServer(initial: Answer = {}) {
	const server = {
		answer: initial,
		/** Milliseconds between the start of the test and each request. */
		requests: [] as number[],
		urls: [] as string[],
	};
	const fetch = (url: string) => {
		server.requests.push(Date.now() - START.getTime());
		server.urls.push(new URL(url).pathname);
		const {
			status = 200,
			headers = {},
			latency = 0,
			isOffline,
		} = server.answer;
		const id = `response-${server.requests.length}`;
		return new Promise((resolve, reject) => {
			const respond = () => {
				if (isOffline) {
					reject(new TypeError("Failed to fetch"));
					return;
				}
				resolve({
					ok: status < 400,
					status,
					statusText: "",
					headers: new Headers(headers),
					json: () => Promise.resolve(collection(id)),
				});
			};
			if (latency) {
				setTimeout(respond, latency);
			} else {
				respond();
			}
		});
	};
	vi.stubGlobal("fetch", fetch);
	return server;
}

function createStore(
	overrides: Partial<FeatureSourceState> = {},
	extraArgument?: object,
) {
	const store = createMapsightStore(
		{[controllerName]: new FeatureSourcesController(controllerName)},
		{},
		{
			[controllerName]: {
				[sourceId]: {
					type: "xhr-json",
					url: "/old.geojson",
					data: null,
					lastUpdate: null,
					lastActionType: null,
					doRefresh: true,
					timer: 1000,
					...overrides,
				},
			},
		},
		null,
		{extraArgument},
	);
	stores.push(store);
	return store;
}

const CACHED_AT = START.getTime() - 30_000;

/** A store whose document cache holds the source since half a minute. */
function createCachedStore(
	entry: Partial<FeatureSourceCacheEntry>,
	overrides?: Partial<FeatureSourceState>,
) {
	const cached = {
		data: collection("cached"),
		fetchedAt: CACHED_AT,
		ageSec: 0,
		bytes: 1,
		...entry,
	} as FeatureSourceCacheEntry;
	const featureSourceCache = {
		get: () => Promise.resolve(cached),
		put: () => Promise.resolve(),
		delete: () => Promise.resolve(),
		estimateTotalBytes: () => Promise.resolve(0),
		evictLRU: () => Promise.resolve(),
	};
	return createStore(overrides, {featureSourceCache});
}

type Store = ReturnType<typeof createMapsightStore>;

/** All stores of a test, which would otherwise listen to the page for ever. */
const stores: Store[] = [];

const current = (store: Store) =>
	(store.getState()[controllerName] as FeatureSourcesState)[sourceId]!;

const change = (store: Store, settings: Partial<FeatureSourceState>) =>
	store.dispatch(merge([controllerName, sourceId], settings));

const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);

/** Async actions run 10 ms after their dispatch. */
async function start(store: Store) {
	store.dispatch(load(controllerName, sourceId));
	await wait(10);
}

function setVisibility(state: DocumentVisibilityState) {
	vi.spyOn(document, "visibilityState", "get").mockReturnValue(state);
	document.dispatchEvent(new window.Event("visibilitychange"));
}

function countPageListeners() {
	let count = 0;
	const add = document.addEventListener.bind(document);
	const remove = document.removeEventListener.bind(document);
	vi.spyOn(document, "addEventListener").mockImplementation(
		(type: string, listener: EventListenerOrEventListenerObject) => {
			count += type === "visibilitychange" ? 1 : 0;
			add(type, listener);
		},
	);
	vi.spyOn(document, "removeEventListener").mockImplementation(
		(type: string, listener: EventListenerOrEventListenerObject) => {
			count -= type === "visibilitychange" ? 1 : 0;
			remove(type, listener);
		},
	);
	return () => count;
}

beforeEach(() => {
	vi.useFakeTimers({now: START});
	vi.spyOn(console, "warn").mockImplementation(() => {});
	// No random part, unless a test asks for it.
	vi.spyOn(Math, "random").mockReturnValue(0);
	vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
});

afterEach(() => {
	stores.splice(0).forEach((store) => store.dispatch(suspendRefresh()));
	vi.clearAllTimers();
	vi.useRealTimers();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe("pauseWhenHidden", () => {
	it("stops refreshing in a hidden page and catches up at once", async () => {
		const server = stubServer();
		const store = createStore({pauseWhenHidden: true});
		await start(store);
		await wait(500);

		setVisibility("hidden");
		await wait(60_000);
		expect(server.requests).toHaveLength(1);

		setVisibility("visible");
		await wait(10);
		expect(server.requests).toHaveLength(2);
		// One request for the whole pause, then the normal interval again.
		await wait(1000);
		expect(server.requests).toHaveLength(3);
	});

	it("keeps the rest of the interval when nothing is due yet", async () => {
		const server = stubServer();
		const store = createStore({pauseWhenHidden: true});
		await start(store);
		setVisibility("hidden");
		await wait(300);
		setVisibility("visible");
		await wait(690);
		expect(server.requests).toHaveLength(1);
		await wait(20);
		expect(server.requests).toHaveLength(2);
	});

	it("keeps refreshing in a hidden page without the setting", async () => {
		const server = stubServer();
		const store = createStore();
		await start(store);
		setVisibility("hidden");
		await wait(5100);
		expect(server.requests).toHaveLength(6);
	});

	it("loads a source for the first time in a hidden page, but only once", async () => {
		const server = stubServer();
		const store = createStore({pauseWhenHidden: true});
		setVisibility("hidden");
		await start(store);
		await wait(5000);
		expect(server.requests).toHaveLength(1);
		expect(current(store).ids).toEqual(["response-1"]);

		setVisibility("visible");
		await wait(10);
		expect(server.requests).toHaveLength(2);
	});

	it("shows the answer of a request that was running when the page got hidden", async () => {
		const server = stubServer({latency: 1500});
		const store = createStore({pauseWhenHidden: true});
		await start(store);
		await wait(1200); // The refresh is due and waits for the answer.
		setVisibility("hidden");
		await wait(5000);
		expect(current(store).ids).toEqual(["response-1"]);
		expect(server.requests).toHaveLength(1);

		setVisibility("visible");
		await wait(10);
		expect(server.requests).toHaveLength(2);
	});

	it("does not send a second request when the page returns before the answer", async () => {
		const server = stubServer({latency: 3000});
		const store = createStore({pauseWhenHidden: true});
		await start(store);
		setVisibility("hidden");
		await wait(1500);
		setVisibility("visible");
		await wait(1000);
		expect(server.requests).toHaveLength(1);
		await wait(520);
		expect(server.requests).toHaveLength(2);
	});

	it("follows the setting when the host changes it later", async () => {
		const server = stubServer();
		const store = createStore();
		await start(store);
		setVisibility("hidden");
		store.dispatch(
			merge([controllerName, sourceId], {pauseWhenHidden: true}),
		);
		await wait(5000);
		expect(server.requests).toHaveLength(1);

		store.dispatch(
			merge([controllerName, sourceId], {pauseWhenHidden: false}),
		);
		await wait(10);
		expect(server.requests).toHaveLength(2);
	});

	it("listens to the page only while a refresh depends on it", async () => {
		const getListenerCount = countPageListeners();
		stubServer();
		const store = createStore();
		await start(store);
		expect(getListenerCount()).toBe(0);

		store.dispatch(
			merge([controllerName, sourceId], {pauseWhenHidden: true}),
		);
		expect(getListenerCount()).toBe(1);
		store.dispatch(suspendRefresh());
		expect(getListenerCount()).toBe(0);
		store.dispatch(resumeRefresh());
		expect(getListenerCount()).toBe(1);
		store.dispatch(removeFeatureSource(controllerName, sourceId));
		expect(getListenerCount()).toBe(0);
	});

	it.each(["server", "native app"])(
		"refreshes without a document (%s)",
		async (environment) => {
			vi.stubGlobal("document", undefined);
			if (environment === "server") {
				vi.stubGlobal("window", undefined);
			}
			const server = stubServer();
			const store = createStore({pauseWhenHidden: true});
			await start(store);
			await wait(1100);
			// A server loads once and never starts a timer.
			expect(server.requests).toHaveLength(
				environment === "server" ? 1 : 2,
			);
		},
	);
});

describe("changes of a refreshing source", () => {
	const stops: Array<{name: string; stop: (store: Store) => void}> = [
		{
			name: "is switched off",
			stop: (store) => change(store, {doRefresh: false}),
		},
		{
			name: "has no interval any more",
			stop: (store) => change(store, {timer: 0}),
		},
		{
			name: "is paused",
			stop: (store) =>
				store.dispatch(
					pauseRefreshUntilNextLoad(controllerName, sourceId),
				),
		},
		{
			name: "is removed",
			stop: (store) =>
				store.dispatch(removeFeatureSource(controllerName, sourceId)),
		},
	];

	it.each(stops)(
		"leave no timer and no listener when it $name",
		async ({stop}) => {
			const getListenerCount = countPageListeners();
			const server = stubServer();
			const store = createStore({pauseWhenHidden: true});
			await start(store);
			expect(vi.getTimerCount()).toBe(1);
			expect(getListenerCount()).toBe(1);

			stop(store);
			expect(vi.getTimerCount()).toBe(0);
			expect(getListenerCount()).toBe(0);
			await wait(5000);
			expect(server.requests).toHaveLength(1);
		},
	);

	it("leave no listener after a timer that has nothing to refresh", async () => {
		const getListenerCount = countPageListeners();
		const server = stubServer();
		const store = createStore({pauseWhenHidden: true});
		await start(store);
		change(store, {doRefresh: false});
		// This load has no timer, and ends the one of the first load.
		store.dispatch(load(controllerName, sourceId, {forceRefresh: true}));
		await wait(20);
		change(store, {doRefresh: true});
		await wait(2000);
		expect(server.requests).toHaveLength(2);
		expect(getListenerCount()).toBe(0);
	});

	it.each([{offFor: 300}, {offFor: 5000}])(
		"let it go on when it is switched on again ($offFor ms)",
		async ({offFor}) => {
			const server = stubServer();
			const store = createStore();
			await start(store);
			change(store, {doRefresh: false});
			await wait(offFor);
			expect(server.requests).toHaveLength(1);
			change(store, {doRefresh: true});
			await wait(Math.max(0, 1000 - offFor) + 10);
			expect(server.requests).toHaveLength(2);
		},
	);

	it.each([
		{timer: 600, next: [600]},
		{timer: 3000, next: [3000]},
		{timer: 200, next: [500, 700]},
	])(
		"apply a new interval to the running wait ($timer ms)",
		async ({timer, next}) => {
			const server = stubServer();
			const store = createStore();
			await start(store);
			await wait(500);
			change(store, {timer});
			await wait(next.at(-1)! - 500 + 25);
			const [first, ...others] = server.requests;
			// Two async actions per round, 10 ms each.
			expect(
				others.map((time) => Math.round((time - first!) / 100) * 100),
			).toEqual(next);
		},
	);

	it("apply a new interval to the wait after a failure", async () => {
		const server = stubServer({status: 500});
		const store = createStore({timer: 60_000});
		await start(store);
		await wait(500);
		change(store, {timer: 1000});
		await wait(1490);
		expect(server.requests).toHaveLength(1);
		await wait(30);
		expect(server.requests).toHaveLength(2);
	});

	it("keep what the server asked for with a new interval", async () => {
		const server = stubServer({
			status: 503,
			headers: {"Retry-After": "30"},
		});
		const store = createStore();
		await start(store);
		change(store, {timer: 500});
		await wait(29_900);
		expect(server.requests).toHaveLength(1);
		await wait(200);
		expect(server.requests).toHaveLength(2);
	});

	it.each([
		{changedAfter: 200, requestedAfter: 1000},
		// The interval has passed, and the refresh waited for the old answer.
		{changedAfter: 1500, requestedAfter: 1500},
	])(
		"ask a new URL without the answer of the old one ($changedAfter ms)",
		async ({changedAfter, requestedAfter}) => {
			const server = stubServer({latency: 30_000});
			const store = createStore();
			await start(store);
			await wait(changedAfter);
			change(store, {url: "/new.geojson"});
			await wait(requestedAfter - changedAfter + 10);
			expect(server.urls).toEqual(["/old.geojson", "/new.geojson"]);
		},
	);
});

describe("a clock that is set back", () => {
	const setBack = () => vi.setSystemTime(Date.now() - 60 * 60_000);

	it("does not make a wait longer than planned", async () => {
		const server = stubServer();
		const store = createStore({pauseWhenHidden: true});
		await start(store);
		setVisibility("hidden");
		setBack();
		setVisibility("visible");
		await wait(500);
		// Each return counts from the first one.
		setVisibility("hidden");
		setVisibility("visible");
		await wait(510);
		expect(server.requests).toHaveLength(2);
	});

	it("does not extend the limit for a response", async () => {
		const server = stubServer({latency: 60 * 60_000});
		await start(createStore());
		setBack();
		await wait(61_100);
		expect(server.requests).toHaveLength(2);
	});
});

describe("suspendRefresh() together with a hidden page", () => {
	const suspend = (store: Store) => store.dispatch(suspendRefresh());
	const resume = (store: Store) => store.dispatch(resumeRefresh());
	const hide = () => setVisibility("hidden");
	const show = () => setVisibility("visible");

	it.each([
		{
			name: "suspend, hide, show, resume",
			steps: [suspend, hide, show, resume],
		},
		{
			name: "suspend, hide, resume, show",
			steps: [suspend, hide, resume, show],
		},
		{
			name: "hide, suspend, show, resume",
			steps: [hide, suspend, show, resume],
		},
		{
			name: "hide, suspend, resume, show",
			steps: [hide, suspend, resume, show],
		},
	])("rests until both have ended: $name", async ({steps}) => {
		const server = stubServer();
		const store = createStore({pauseWhenHidden: true});
		await start(store);
		for (const step of steps) {
			step(store);
			if (step !== steps.at(-1)) {
				await wait(2000);
				expect(server.requests).toHaveLength(1);
			}
		}
		await wait(10);
		expect(server.requests).toHaveLength(2);
	});
});

describe("waiting after failed loads", () => {
	/** Seconds between the requests, without the 10 ms of the action queue. */
	const getGaps = (requests: number[]) =>
		requests
			.slice(1)
			.map(
				(time, index) =>
					Math.round((time - requests[index]!) / 100) / 10,
			);

	it("doubles the interval up to eight times and returns to it after a success", async () => {
		const server = stubServer({status: 500});
		const store = createStore();
		await start(store);
		await wait(2010 + 4010 + 8010 + 8010);
		expect(getGaps(server.requests)).toEqual([2, 4, 8, 8]);

		server.answer = {};
		await wait(8010);
		expect(current(store).error).toBeUndefined();
		await wait(1010);
		expect(getGaps(server.requests).slice(-2)).toEqual([8, 1]);

		server.answer = {status: 500};
		await wait(1010 + 2010);
		expect(getGaps(server.requests).slice(-2)).toEqual([1, 2]);
	});

	it.each([
		{timer: 60_000, gaps: [120, 240, 300, 300]},
		{timer: 10 * 60_000, gaps: [600, 600]},
	])(
		"waits at most 5 minutes or one interval of $timer ms",
		async ({timer, gaps}) => {
			const server = stubServer({status: 502});
			const store = createStore({timer});
			await start(store);
			await wait(gaps.reduce((sum, gap) => sum + gap * 1000 + 10, 0));
			expect(getGaps(server.requests)).toEqual(gaps);
		},
	);

	it.each([
		{random: 0, delay: 2000},
		{random: 0.5, delay: 2200},
		{random: 0.999, delay: 2399.6},
	])("adds up to 20 percent at random ($random)", async ({random, delay}) => {
		vi.spyOn(Math, "random").mockReturnValue(random);
		const server = stubServer({status: 500});
		await start(createStore());
		await wait(Math.floor(delay) - 1);
		expect(server.requests).toHaveLength(1);
		await wait(12);
		expect(server.requests).toHaveLength(2);
	});

	it("never adds a random part to the normal interval", async () => {
		vi.spyOn(Math, "random").mockReturnValue(0.9);
		const server = stubServer();
		await start(createStore());
		await wait(2020);
		expect(getGaps(server.requests)).toEqual([1, 1]);
	});

	it.each<{
		name: string;
		status: number;
		headers: Record<string, string>;
		seconds: number;
	}>([
		{
			name: "seconds",
			status: 503,
			headers: {"Retry-After": "30"},
			seconds: 30,
		},
		{
			name: "seconds with 429",
			status: 429,
			headers: {"Retry-After": "30"},
			seconds: 30,
		},
		{
			name: "a date",
			status: 503,
			headers: {"Retry-After": "Mon, 04 May 2026 12:00:30 GMT"},
			seconds: 29,
		},
		{
			name: "a date by the clock of the server",
			status: 503,
			headers: {
				"Retry-After": "Mon, 04 May 2026 15:00:30 GMT",
				Date: "Mon, 04 May 2026 15:00:00 GMT",
			},
			seconds: 30,
		},
		{
			name: "less than the doubled interval",
			status: 503,
			headers: {"Retry-After": "1"},
			seconds: 2,
		},
		{
			name: "something unreadable",
			status: 503,
			headers: {"Retry-After": "soon"},
			seconds: 2,
		},
		...["-45", "+45", "4.5", "2026-05-04T12:00:30Z"].map((value) => ({
			name: `no seconds and no date (${value})`,
			status: 503,
			headers: {
				"Retry-After": value,
				Date: "Mon, 04 May 2026 12:00:00 GMT",
			},
			seconds: 2,
		})),
		{
			name: "a date in the older form",
			status: 503,
			headers: {"Retry-After": "Monday, 04-May-26 12:00:30 GMT"},
			seconds: 29,
		},
		{
			name: "a time in the past",
			status: 503,
			headers: {"Retry-After": "Mon, 04 May 2020 12:00:30 GMT"},
			seconds: 2,
		},
		{
			name: "seconds with another status",
			status: 500,
			headers: {"Retry-After": "30"},
			seconds: 2,
		},
		{
			name: "weeks",
			status: 503,
			headers: {"Retry-After": "9999999"},
			seconds: 24 * 60 * 60,
		},
	])("follows Retry-After: $name", async ({status, headers, seconds}) => {
		const server = stubServer({status, headers});
		await start(createStore());
		await wait(seconds * 1000 - 20);
		expect(server.requests).toHaveLength(1);
		await wait(1100);
		expect(server.requests).toHaveLength(2);
	});

	it("counts the wait from the failure of a slow request", async () => {
		const server = stubServer({status: 504, latency: 5000});
		await start(createStore());
		await wait(5000 + 1990);
		expect(server.requests).toHaveLength(1);
		await wait(30);
		expect(server.requests).toHaveLength(2);
	});

	it("keeps the normal interval while the device is offline", async () => {
		// eslint-disable-next-line n/no-unsupported-features/node-builtins -- the navigator of jsdom
		vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(false);
		const server = stubServer({isOffline: true});
		await start(createStore());
		await wait(3030);
		expect(getGaps(server.requests)).toEqual([1, 1, 1]);
	});

	it("waits longer when an online device cannot reach the server", async () => {
		const server = stubServer({isOffline: true});
		await start(createStore());
		await wait(2010 + 4010);
		expect(getGaps(server.requests)).toEqual([2, 4]);
	});

	it("does not slow down a source that asks no server", async () => {
		const store = createStore({type: "noop", url: undefined});
		const starts: number[] = [];
		let requestId: number | undefined;
		store.subscribe(() => {
			if (current(store).requestId !== requestId) {
				requestId = current(store).requestId;
				starts.push(Date.now());
			}
		});
		await start(store);
		await wait(2020);
		expect(current(store).error).toBeDefined();
		expect(getGaps(starts)).toEqual([1, 1]);
	});

	it("starts again with a new URL and its normal interval", async () => {
		const server = stubServer({status: 500});
		const store = createStore();
		await start(store);
		await wait(2010 + 4010); // The third failure asks for 8 seconds.
		await wait(500);
		store.dispatch(
			merge([controllerName, sourceId], {url: "/new.geojson"}),
		);
		await wait(520);
		expect(server.urls).toEqual([
			"/old.geojson",
			"/old.geojson",
			"/old.geojson",
			"/new.geojson",
		]);
		await wait(2010);
		expect(getGaps(server.requests).slice(-1)).toEqual([2]);
	});

	it("does not blame a new URL for a late failure of the old one", async () => {
		const server = stubServer({status: 500, latency: 500});
		const store = createStore();
		await start(store);
		store.dispatch(
			merge([controllerName, sourceId], {url: "/new.geojson"}),
		);
		await wait(1010);
		expect(server.urls).toEqual(["/old.geojson", "/new.geojson"]);
	});

	it.each(["stale-if-error=3600", "stale-while-revalidate=3600"])(
		"waits also when the document cache hides the failure (%s)",
		async (policy) => {
			const server = stubServer({
				status: 503,
				headers: {"Retry-After": "600"},
			});
			const store = createCachedStore({
				cacheControl: `max-age=1, ${policy}`,
			});
			await start(store);
			await wait(10);
			expect(current(store).ids).toEqual(["cached"]);
			expect(current(store).error).toBeUndefined();

			await wait(599_000);
			expect(server.requests).toHaveLength(1);
			await wait(1100);
			expect(server.requests).toHaveLength(2);
		},
	);

	it("lets a host load at once while the source waits", async () => {
		const server = stubServer({status: 500});
		const store = createStore();
		await start(store);
		await wait(500);
		server.answer = {};
		store.dispatch(load(controllerName, sourceId, {forceRefresh: true}));
		await wait(20);
		expect(current(store).ids).toEqual(["response-2"]);
		await wait(1010);
		expect(server.requests).toHaveLength(3);
	});

	it("keeps the wait in a hidden page and does not ask earlier on return", async () => {
		const server = stubServer({
			status: 503,
			headers: {"Retry-After": "60"},
		});
		const store = createStore({pauseWhenHidden: true});
		await start(store);
		setVisibility("hidden");
		await wait(30_000);
		setVisibility("visible");
		await wait(29_000);
		expect(server.requests).toHaveLength(1);
		await wait(1100);
		expect(server.requests).toHaveLength(2);
	});

	it("does not refresh a source that is paused until its next load", async () => {
		const server = stubServer({status: 500});
		const store = createStore();
		await start(store);
		store.dispatch(pauseRefreshUntilNextLoad(controllerName, sourceId));
		await wait(20_000);
		expect(server.requests).toHaveLength(1);
	});
});

describe("loadedAt", () => {
	const now = () => Date.now();

	it("is the time of the response and stays when a load fails", async () => {
		const server = stubServer({latency: 200});
		const store = createStore();
		await start(store);
		await wait(200);
		const loadedAt = now();
		expect(server.requests).toHaveLength(1);
		await wait(10); // Async actions write later than the response arrives.
		expect(current(store).loadedAt).toBe(loadedAt);

		server.answer = {status: 500};
		await wait(1000);
		expect(current(store).error).toBeDefined();
		expect(current(store).loadedAt).toBe(loadedAt);
	});

	it("does not change when a load only uses the data in the state again", async () => {
		stubServer();
		const store = createStore({doRefresh: false});
		await start(store);
		await wait(10);
		const {loadedAt} = current(store);
		expect(loadedAt).toBe(now() - 10);

		await wait(5000);
		await start(store);
		await wait(10);
		expect(current(store).lastUpdate).toBeGreaterThan(loadedAt!);
		expect(current(store).loadedAt).toBe(loadedAt);
	});

	it("is unknown for data of the configuration", async () => {
		stubServer();
		const store = createStore({data: collection("configured")});
		await start(store);
		await wait(10);
		expect(current(store).ids).toEqual(["configured"]);
		expect(current(store).loadedAt).toBeNull();
	});

	it("does not change with edits and undo", async () => {
		stubServer();
		const store = createStore({doRefresh: false, enableHistory: true});
		await start(store);
		await wait(10);
		const {loadedAt} = current(store);
		await wait(5000);
		store.dispatch(
			addFeature(
				controllerName,
				sourceId,
				collection("drawn").features![0]!,
			),
		);
		expect(current(store).loadedAt).toBe(loadedAt);
		store.dispatch(undo(controllerName, sourceId));
		expect(current(store).loadedAt).toBe(loadedAt);
	});

	it("is now when a host hands data over", async () => {
		const store = createStore({type: "noop", url: undefined});
		store.dispatch(setData(controllerName, sourceId, collection("pushed")));
		expect(current(store).loadedAt).toBe(now());
		await wait(1000);
		store.dispatch(
			loadSuccess(controllerName, sourceId, collection("manual")),
		);
		await wait(10);
		expect(current(store).loadedAt).toBe(now());
		store.dispatch(loadFailure(controllerName, sourceId, "broken"));
		await wait(10);
		expect(current(store).loadedAt).toBe(now() - 10);
	});

	it("is empty after the URL has changed", async () => {
		stubServer();
		const store = createStore();
		await start(store);
		await wait(10);
		expect(current(store).loadedAt).toBeGreaterThan(0);
		store.dispatch(
			merge([controllerName, sourceId], {url: "/new.geojson"}),
		);
		expect(current(store).loadedAt).toBeNull();
	});

	describe("with a document cache", () => {
		it("is the time at which the cached document was fetched", async () => {
			const server = stubServer();
			const store = createCachedStore(
				{cacheControl: "max-age=60"},
				{doRefresh: false},
			);
			await start(store);
			await wait(10);
			expect(server.requests).toHaveLength(0);
			expect(current(store).ids).toEqual(["cached"]);
			expect(current(store).loadedAt).toBe(CACHED_AT);
		});

		it("is now when the server confirms the cached document", async () => {
			stubServer({status: 304});
			const store = createCachedStore(
				{cacheControl: "no-cache", etag: '"1"'},
				{doRefresh: false},
			);
			await start(store);
			await wait(10);
			expect(current(store).ids).toEqual(["cached"]);
			expect(current(store).loadedAt).toBe(now() - 10);
		});
	});
});
