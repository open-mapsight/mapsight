import {execFileSync} from "node:child_process";

import type {ComponentProps} from "react";
import {Provider} from "react-redux";

import {combineReducers, configureStore} from "@reduxjs/toolkit";
import {act, cleanup, fireEvent, render, screen} from "@testing-library/react";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {ANIMATE} from "@mapsight/core/lib/map/actions";
import {
	getGeolocation,
	getGeolocationSuccess,
} from "@mapsight/core/lib/user-geolocation/actions";
import {UserGeolocationController} from "@mapsight/core/lib/user-geolocation/controller";
import {createUserGeolocationAsFeatureSelector} from "@mapsight/core/lib/user-geolocation/selectors";
import type {Action} from "@mapsight/core/types";

import {USER_GEOLOCATION} from "../../config/constants/controllers";
import {announceStatus} from "../../helpers/announce-status";
import {setDocumentLanguage} from "../../helpers/i18n";
import UserGeoLocationButton from "./user-geo-location-button";

vi.mock("../../helpers/announce-status", () => ({announceStatus: vi.fn()}));

// `hasGeolocationSupport` is evaluated at import time, so the stub must exist first.
const geolocation = vi.hoisted(() => {
	const stub = {
		getCurrentPosition: vi.fn<Geolocation["getCurrentPosition"]>(),
	};
	Object.defineProperty(globalThis.navigator, "geolocation", {
		configurable: true,
		value: stub,
	});
	return stub;
});

const BLOCKED =
	"Location access is blocked in your browser or device settings.";

// Complete requests explicitly so the tests can choose their order.
function failPosition(index: number, code: 1 | 3) {
	const failure = geolocation.getCurrentPosition.mock.calls[index]![1]!;
	act(() => {
		failure({
			code,
			message: code === 1 ? "User denied Geolocation" : "Timed out",
			PERMISSION_DENIED: 1,
			POSITION_UNAVAILABLE: 2,
			TIMEOUT: 3,
		});
	});
}

function deny(index = 0) {
	failPosition(index, 1);
}

function resolvePosition(index: number, latitude: number, longitude: number) {
	const success: PositionCallback =
		geolocation.getCurrentPosition.mock.calls[index]![0];
	act(() => {
		success({
			coords: {latitude, longitude, accuracy: 10},
		} as GeolocationPosition);
	});
}

function renderButton(
	props: ComponentProps<typeof UserGeoLocationButton> = {},
) {
	const controller = new UserGeolocationController(USER_GEOLOCATION);
	const store = configureStore({
		reducer: combineReducers({
			[USER_GEOLOCATION]: (state = {}, action: Action) =>
				controller.reduce(state, action),
		}),
	});

	const dispatch = vi.spyOn(store, "dispatch");
	const {unmount, rerender} = render(
		<Provider store={store}>
			<UserGeoLocationButton {...props} />
		</Provider>,
	);

	return {
		button: screen.getByRole("button", {name: "jump to your location"}),
		store,
		dispatch,
		unmount,
		rerender,
	};
}

beforeEach(() => {
	setDocumentLanguage("en");
	geolocation.getCurrentPosition.mockReset();
	vi.mocked(announceStatus).mockClear();
});

afterEach(() => {
	cleanup();
	vi.useRealTimers();
});

describe("UserGeoLocationButton", () => {
	it("accepts a click while an earlier background request is pending", () => {
		const onLocate = vi.fn();
		const {button, store} = renderButton({onLocate});
		act(() => {
			store.dispatch(getGeolocation());
		});
		fireEvent.click(button);
		expect(geolocation.getCurrentPosition).toHaveBeenCalledTimes(2);
		resolvePosition(1, 12, 34);
		expect(button.hasAttribute("aria-disabled")).toBe(false);
		resolvePosition(0, 45, 67);
		expect(onLocate).toHaveBeenCalledExactlyOnceWith({
			latitude: 12,
			longitude: 34,
		});
	});

	it("keeps the click pending when a later background request finishes first", () => {
		const onLocate = vi.fn();
		const {button, store} = renderButton({onLocate});
		fireEvent.click(button);
		act(() => {
			store.dispatch(getGeolocation());
		});
		resolvePosition(1, 45, 67);
		expect(onLocate).not.toHaveBeenCalled();
		fireEvent.click(button);
		expect(geolocation.getCurrentPosition).toHaveBeenCalledTimes(2);
		resolvePosition(0, 12, 34);
		expect(onLocate).toHaveBeenCalledExactlyOnceWith({
			latitude: 12,
			longitude: 34,
		});
	});

	it("keeps a click timeout visible when a newer request already succeeded", () => {
		const {button, store} = renderButton();
		fireEvent.click(button);
		act(() => {
			store.dispatch(getGeolocation());
		});
		resolvePosition(1, 45, 67);
		vi.mocked(announceStatus).mockClear();

		failPosition(0, 3);

		const timeout =
			"Finding your location took too long. Please try again.";
		expect(screen.getByText(timeout)).toBeTruthy();
		expect(announceStatus).toHaveBeenCalledExactlyOnceWith(timeout);
		act(() => {
			store.dispatch(getGeolocation());
		});
		expect(screen.getByText(timeout)).toBeTruthy();
		resolvePosition(2, 12, 34);
		expect(screen.queryByText(timeout)).toBeNull();
		expect(announceStatus).toHaveBeenCalledExactlyOnceWith(timeout);
	});

	it("delivers a slow result to the latest committed onLocate", () => {
		const original = vi.fn();
		const latest = vi.fn();
		const {button, store, rerender} = renderButton({onLocate: original});
		fireEvent.click(button);
		rerender(
			<Provider store={store}>
				<UserGeoLocationButton onLocate={latest} />
			</Provider>,
		);
		resolvePosition(0, 12, 34);
		expect(original).not.toHaveBeenCalled();
		expect(latest).toHaveBeenCalledExactlyOnceWith({
			latitude: 12,
			longitude: 34,
		});
	});

	it.each([true, false])(
		"announces a click failure once even with a concurrent success (failure first: %s)",
		(failureFirst) => {
			const {button, store} = renderButton();
			fireEvent.click(button);
			act(() => {
				store.dispatch(getGeolocation());
			});
			vi.mocked(announceStatus).mockClear();
			act(() => {
				if (failureFirst) {
					deny();
					resolvePosition(1, 45, 67);
				} else {
					resolvePosition(1, 45, 67);
					deny();
				}
			});
			expect(announceStatus).toHaveBeenCalledExactlyOnceWith(BLOCKED);
		},
	);

	it("announces a click failure immediately while a newer request is still pending", () => {
		const {button, store} = renderButton();
		fireEvent.click(button);
		act(() => {
			store.dispatch(getGeolocation());
		});
		vi.mocked(announceStatus).mockClear();
		deny();
		expect(announceStatus).toHaveBeenCalledExactlyOnceWith(BLOCKED);
		expect(button.hasAttribute("aria-busy")).toBe(false);
		expect(button.hasAttribute("aria-disabled")).toBe(false);
		resolvePosition(1, 45, 67);
		expect(announceStatus).toHaveBeenCalledExactlyOnceWith(BLOCKED);
	});

	it("clears the busy state and retry timer when the browser throws", () => {
		vi.useFakeTimers();
		const {button} = renderButton();
		const timers = vi.getTimerCount();
		geolocation.getCurrentPosition.mockImplementationOnce(() => {
			throw new Error("Location service unavailable");
		});
		fireEvent.click(button);
		expect(button.hasAttribute("aria-busy")).toBe(false);
		expect(button.hasAttribute("aria-disabled")).toBe(false);
		expect(vi.getTimerCount()).toBe(timers);
		fireEvent.click(button);
		expect(button.getAttribute("aria-busy")).toBe("true");
		resolvePosition(1, 12, 34);
		expect(vi.getTimerCount()).toBe(timers);
	});

	it("still accepts a slow result if the user has not retried", () => {
		vi.useFakeTimers();
		const onLocate = vi.fn();
		const {button} = renderButton({onLocate});
		fireEvent.click(button);
		act(() => {
			vi.advanceTimersByTime(10_000);
		});
		expect(button.className).not.toContain("geo-location--requesting");
		expect(button.hasAttribute("aria-busy")).toBe(false);
		resolvePosition(0, 12, 34);
		expect(onLocate).toHaveBeenCalledExactlyOnceWith({
			latitude: 12,
			longitude: 34,
		});
	});

	it("allows retry after an unanswered request and ignores its late success", () => {
		vi.useFakeTimers();
		const onLocate = vi.fn();
		const {button} = renderButton({onLocate});
		fireEvent.click(button);
		act(() => {
			vi.advanceTimersByTime(10_000);
		});
		expect(button.hasAttribute("aria-disabled")).toBe(false);
		fireEvent.click(button);
		resolvePosition(0, 45, 67);
		expect(onLocate).not.toHaveBeenCalled();
		expect(button.getAttribute("aria-disabled")).toBe("true");
		resolvePosition(1, 12, 34);
		expect(onLocate).toHaveBeenCalledExactlyOnceWith({
			latitude: 12,
			longitude: 34,
		});
	});

	it("ignores a superseded failure after the retry has succeeded", () => {
		vi.useFakeTimers();
		const {button, store} = renderButton();
		fireEvent.click(button);
		act(() => {
			vi.advanceTimersByTime(10_000);
		});
		fireEvent.click(button);
		resolvePosition(1, 12, 34);
		const latest = store.getState();
		vi.mocked(announceStatus).mockClear();
		deny(0);
		expect(announceStatus).not.toHaveBeenCalled();
		expect(store.getState()).toBe(latest);
	});

	it("cleans up the retry timer and ignores results after unmount", () => {
		vi.useFakeTimers();
		const onLocate = vi.fn();
		const {button, unmount} = renderButton({onLocate});
		const timers = vi.getTimerCount();
		fireEvent.click(button);
		unmount();
		expect(vi.getTimerCount()).toBe(timers);
		resolvePosition(0, 12, 34);
		expect(onLocate).not.toHaveBeenCalled();
	});

	it("does not show a background failure as the button's own error", () => {
		const onLocate = vi.fn();
		const {button, store} = renderButton({onLocate});
		fireEvent.click(button);
		act(() => {
			store.dispatch(getGeolocation());
		});
		deny(1);
		expect(screen.queryByText(BLOCKED)).toBeNull();
		resolvePosition(0, 12, 34);
		expect(onLocate).toHaveBeenCalledExactlyOnceWith({
			latitude: 12,
			longitude: 34,
		});
	});

	it("waits for the new position and centers once even at zero coordinates", () => {
		const {button, store, dispatch} = renderButton();
		act(() => {
			store.dispatch(getGeolocationSuccess(12, 34, 10));
		});
		fireEvent.click(button);
		expect(dispatch).not.toHaveBeenCalledWith(
			expect.objectContaining({type: ANIMATE}),
		);
		resolvePosition(0, 0, 0);
		expect(dispatch).toHaveBeenCalledWith(
			expect.objectContaining({
				type: ANIMATE,
				options: {
					center: [expect.closeTo(0), expect.closeTo(0)],
					duration: 500,
				},
			}),
		);
		act(() => {
			store.dispatch(getGeolocationSuccess(13, 35, 10));
		});
		expect(
			dispatch.mock.calls.filter(([action]) => action.type === ANIMATE),
		).toHaveLength(1);
	});

	it("does not move on a background update after a denied request", () => {
		const {button, store, dispatch} = renderButton();
		fireEvent.click(button);
		deny();
		screen.getByText(BLOCKED);
		act(() => {
			store.dispatch(getGeolocationSuccess(12, 34, 10));
		});
		expect(screen.queryByText(BLOCKED)).toBeNull();
		expect(dispatch).not.toHaveBeenCalledWith(
			expect.objectContaining({type: ANIMATE}),
		);
	});

	it("passes options and delegates one result to the host without moving the map", () => {
		const onLocate = vi.fn();
		const positionOptions = {enableHighAccuracy: true, timeout: 5000};
		const {button, dispatch} = renderButton({onLocate, positionOptions});
		act(() => {
			fireEvent.click(button);
			fireEvent.click(button);
		});
		expect(button.getAttribute("aria-disabled")).toBe("true");
		expect(geolocation.getCurrentPosition).toHaveBeenCalledExactlyOnceWith(
			expect.any(Function),
			expect.any(Function),
			positionOptions,
		);
		expect(onLocate).not.toHaveBeenCalled();
		resolvePosition(0, 12, 0);
		expect(onLocate).toHaveBeenCalledExactlyOnceWith({
			longitude: 0,
			latitude: 12,
		});
		expect(button.hasAttribute("aria-disabled")).toBe(false);
		expect(dispatch).not.toHaveBeenCalledWith(
			expect.objectContaining({type: ANIMATE}),
		);
	});

	it("does not pass previous coordinates to the host on a failed retry", () => {
		const onLocate = vi.fn();
		const {button} = renderButton({onLocate});
		fireEvent.click(button);
		resolvePosition(0, 12, 34);
		expect(onLocate).toHaveBeenCalledOnce();
		fireEvent.click(button);
		deny(1);
		screen.getByText(BLOCKED);
		expect(onLocate).toHaveBeenCalledOnce();
	});

	it("shows and announces why a click could not locate the user", () => {
		const {button} = renderButton();

		expect(screen.queryByText(BLOCKED)).toBeNull();

		fireEvent.click(button);

		deny();
		const message = screen.getByText(BLOCKED);
		expect(message.closest(".ms3-async-status--overlay")).toBeTruthy();
		expect(button.className).toContain(
			"ms3-map-overlay__button--geo-location--error",
		);
		expect(announceStatus).toHaveBeenLastCalledWith(BLOCKED);
		// The card is visual only, so the reason is not announced twice.
		expect(screen.queryByRole("alert")).toBeNull();
	});

	it("shows the reason beside the button, not in the column of controls", () => {
		const {button} = renderButton();
		const row = button.parentElement;
		button.focus();

		fireEvent.click(button);

		deny();
		const message = screen.getByText(BLOCKED);
		expect(row?.className).toBe("ms3-map-overlay__button-row");
		expect(
			message.closest(".ms3-map-overlay__button-notice")?.parentElement,
		).toBe(row);
		// The same element, so it keeps the focus.
		expect(document.activeElement).toBe(button);
	});

	it("can be dismissed and comes back on the next failed click", () => {
		const {button} = renderButton();

		fireEvent.click(button);
		deny();
		screen.getByText(BLOCKED);
		fireEvent.click(screen.getByRole("button", {name: "close"}));
		expect(screen.queryByText(BLOCKED)).toBeNull();

		fireEvent.click(button);
		deny(1);
		expect(screen.getByText(BLOCKED)).toBeTruthy();
	});

	it("clears the error immediately and handles a successful retry", () => {
		const onLocate = vi.fn();
		const {button, store} = renderButton({onLocate});
		const marker = createUserGeolocationAsFeatureSelector(USER_GEOLOCATION);
		act(() => {
			store.dispatch(getGeolocationSuccess(12, 34, 10));
		});
		expect(marker(store.getState()).data).not.toBeNull();
		fireEvent.click(button);
		deny();
		screen.getByText(BLOCKED);
		expect(marker(store.getState()).data).toBeNull();

		fireEvent.click(button);
		expect(marker(store.getState()).data).toBeNull();
		expect(screen.queryByText(BLOCKED)).toBeNull();
		expect(button.className).not.toContain("geo-location--error");
		expect(onLocate).not.toHaveBeenCalled();
		resolvePosition(1, 0, 34);
		expect(onLocate).toHaveBeenCalledExactlyOnceWith({
			latitude: 0,
			longitude: 34,
		});
	});

	it("clamps polar latitudes to finite Web Mercator coordinates", () => {
		const {button, dispatch} = renderButton();
		fireEvent.click(button);
		resolvePosition(0, 90, 0);
		const animateCall = dispatch.mock.calls.find(
			([action]) => (action as {type?: string})?.type === ANIMATE,
		);
		const center = (
			animateCall?.[0] as {options?: {center?: [number, number]}}
		)?.options?.center;
		expect(center).toHaveLength(2);
		expect(center?.[0]).toBe(0);
		expect(Number.isFinite(center?.[1])).toBe(true);
		expect(center?.[1]).toBeGreaterThan(20_000_000);
	});

	it("bundles without proj4 or OpenLayers runtime imports", () => {
		const imports = execFileSync(
			process.execPath,
			[
				"../../__tests__/helpers/openLayersImports.ts",
				"--forbid=proj4",
				"./user-geo-location-button.tsx",
			],
			{cwd: import.meta.dirname, encoding: "utf8"},
		);
		expect(imports).toBe("");
	});
});
