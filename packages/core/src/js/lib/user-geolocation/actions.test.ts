import {configureStore} from "@reduxjs/toolkit";
import {afterEach, expect, it, vi} from "vitest";

import type {Action, State} from "@/types";

import {
	ERROR_NO_GEOLOCATION_SUPPORT,
	ERROR_PERMISSION_DENIED,
	ERROR_UNKNOWN,
	REQUEST_GEOLOCATION,
	getGeolocationFailure,
	getGeolocationSuccess,
} from "./actions";
import {UserGeolocationController} from "./controller";

function createStore() {
	const controller = new UserGeolocationController("location");
	return configureStore({
		reducer: (state: State = {}, action: Action) =>
			controller.reduce(state, action),
	});
}

// Support is detected when the helpers module loads.
async function setup(supported = true) {
	const getCurrentPosition = vi.fn<Geolocation["getCurrentPosition"]>();
	const nav = supported ? {geolocation: {getCurrentPosition}} : {};
	vi.stubGlobal("navigator", nav);
	vi.stubGlobal("window", {navigator: nav});
	vi.resetModules();
	const {getGeolocation} = await import("./actions");
	return {store: createStore(), getGeolocation, getCurrentPosition};
}

afterEach(() => {
	vi.unstubAllGlobals();
	vi.resetModules();
});

const position = {
	coords: {latitude: 12, longitude: 34, accuracy: 10},
} as GeolocationPosition;
const denied = {
	code: 1,
	message: "Denied",
	PERMISSION_DENIED: 1,
	POSITION_UNAVAILABLE: 2,
	TIMEOUT: 3,
} as const;

it.each([true, false])(
	"keeps the latest position when an older request fails (older finishes first: %s)",
	async (olderFirst) => {
		const {store, getGeolocation, getCurrentPosition} = await setup();
		const older = vi.fn();
		const newer = vi.fn();
		store.dispatch(getGeolocation(undefined, older));
		store.dispatch(getGeolocation(undefined, newer));
		const reject = getCurrentPosition.mock.calls[0]![1]!;
		const resolve = getCurrentPosition.mock.calls[1]![0];
		if (olderFirst) {
			const pending = store.getState();
			reject(denied);
			expect(store.getState()).toBe(pending);
			expect(pending.isRequesting).toBe(true);
			resolve(position);
		} else {
			resolve(position);
			const completed = store.getState();
			reject(denied);
			expect(store.getState()).toBe(completed);
		}
		expect(store.getState()).toMatchObject({
			...position.coords,
			error: null,
			isRequesting: false,
		});
		expect(store.getState()).not.toHaveProperty("requestId");
		expect(older).toHaveBeenCalledExactlyOnceWith({
			error: ERROR_PERMISSION_DENIED,
		});
		expect(newer).toHaveBeenCalledExactlyOnceWith({
			latitude: 12,
			longitude: 34,
		});
	},
);

it("keeps a newer failure when the older request succeeds", async () => {
	const {store, getGeolocation, getCurrentPosition} = await setup();
	const onResult = vi.fn();
	store.dispatch(getGeolocation(undefined, onResult));
	store.dispatch(getGeolocation());
	getCurrentPosition.mock.calls[1]![1]!(denied);
	const failed = store.getState();
	getCurrentPosition.mock.calls[0]![0](position);
	expect(store.getState()).toBe(failed);
	expect(failed).toMatchObject({
		error: ERROR_PERMISSION_DENIED,
		isRequesting: false,
	});
	expect(failed).not.toHaveProperty("requestId");
	expect(onResult).toHaveBeenCalledExactlyOnceWith({
		latitude: 12,
		longitude: 34,
	});
});

it("keeps the newer position when two dispatches of the same thunk succeed out of order", async () => {
	const {store, getGeolocation, getCurrentPosition} = await setup();
	const request = getGeolocation();
	store.dispatch(request);
	store.dispatch(request);
	getCurrentPosition.mock.calls[1]![0](position);
	getCurrentPosition.mock.calls[0]![0]({
		coords: {...position.coords, latitude: 56},
	} as GeolocationPosition);
	expect(store.getState()).toMatchObject(position.coords);
});

it("tracks the latest request separately in each store", async () => {
	const {store, getGeolocation, getCurrentPosition} = await setup();
	const other = createStore();
	const request = getGeolocation();
	store.dispatch(request);
	other.dispatch(request);
	getCurrentPosition.mock.calls[0]![0](position);
	expect(store.getState()).toMatchObject(position.coords);
	expect(other.getState().isRequesting).toBe(true);
	getCurrentPosition.mock.calls[1]![1]!(denied);
	expect(other.getState().error).toBe(ERROR_PERMISSION_DENIED);
});

it("accepts legacy untagged starts and completions", () => {
	const store = createStore();
	store.dispatch({type: REQUEST_GEOLOCATION});
	store.dispatch(getGeolocationSuccess(0, 34, 10));
	expect(store.getState()).toMatchObject({
		latitude: 0,
		longitude: 34,
		isRequesting: false,
	});
	store.dispatch(getGeolocationFailure(ERROR_PERMISSION_DENIED));
	expect(store.getState()).toMatchObject({
		latitude: 0,
		error: ERROR_PERMISSION_DENIED,
	});
});

it("preserves the unsupported action and notifies an optional callback on dispatch", async () => {
	const {store, getGeolocation} = await setup(false);
	expect(getGeolocation()).toEqual(
		getGeolocationFailure(ERROR_NO_GEOLOCATION_SUPPORT),
	);
	const onResult = vi.fn();
	store.dispatch(getGeolocation(undefined, onResult));
	expect(store.getState()).toMatchObject({
		error: ERROR_NO_GEOLOCATION_SUPPORT,
		isRequesting: false,
	});
	expect(onResult).toHaveBeenCalledExactlyOnceWith({
		error: ERROR_NO_GEOLOCATION_SUPPORT,
	});
});

it("finishes a request if the browser throws synchronously", async () => {
	const {store, getGeolocation, getCurrentPosition} = await setup();
	getCurrentPosition.mockImplementation(() => {
		throw new Error("Location service unavailable");
	});
	const onResult = vi.fn();
	store.dispatch(getGeolocation(undefined, onResult));
	expect(store.getState()).toMatchObject({
		error: ERROR_UNKNOWN,
		isRequesting: false,
	});
	// A browser wrapper that queued a callback before throwing must not settle twice.
	getCurrentPosition.mock.calls[0]![0](position);
	expect(onResult).toHaveBeenCalledExactlyOnceWith({error: ERROR_UNKNOWN});
});

it("propagates host exceptions without changing a synchronous success into a failure", async () => {
	const {store, getGeolocation, getCurrentPosition} = await setup();
	getCurrentPosition.mockImplementation((resolve) => resolve(position));
	const error = new Error("Host callback failed");
	const onResult = vi.fn(() => {
		throw error;
	});
	expect(() => store.dispatch(getGeolocation(undefined, onResult))).toThrow(
		error,
	);
	expect(onResult).toHaveBeenCalledOnce();
	expect(store.getState()).toMatchObject({...position.coords, error: null});
});
