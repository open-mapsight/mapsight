import {Provider} from "react-redux";

import {combineReducers, configureStore} from "@reduxjs/toolkit";
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {UserGeolocationController} from "@mapsight/core/lib/user-geolocation/controller";
import type {Action} from "@mapsight/core/types";

import {USER_GEOLOCATION} from "../../config/constants/controllers";
import {announceStatus} from "../../helpers/announce-status";
import {setDocumentLanguage} from "../../helpers/i18n";
import UserGeoLocationButton from "./user-geo-location-button";

vi.mock("../../helpers/announce-status", () => ({announceStatus: vi.fn()}));

// `hasGeolocationSupport` is evaluated at import time, so the stub must exist first.
const geolocation = vi.hoisted(() => {
	const stub = {getCurrentPosition: vi.fn()};
	Object.defineProperty(globalThis.navigator, "geolocation", {
		configurable: true,
		value: stub,
	});
	return stub;
});

const BLOCKED =
	"Location access is blocked in your browser or device settings.";

// Browsers report the result in a later task, never synchronously.
function deny() {
	geolocation.getCurrentPosition.mockImplementation(
		(_success: PositionCallback, failure: PositionErrorCallback) => {
			setTimeout(() =>
				failure({
					code: 1,
					message: "User denied Geolocation",
					PERMISSION_DENIED: 1,
					POSITION_UNAVAILABLE: 2,
					TIMEOUT: 3,
				}),
			);
		},
	);
}

function allow() {
	geolocation.getCurrentPosition.mockImplementation(
		(success: PositionCallback) => {
			setTimeout(() =>
				success({
					coords: {latitude: 0, longitude: 0, accuracy: 10},
				} as GeolocationPosition),
			);
		},
	);
}

function renderButton() {
	const controller = new UserGeolocationController(USER_GEOLOCATION);
	const store = configureStore({
		reducer: combineReducers({
			[USER_GEOLOCATION]: (state = {}, action: Action) =>
				controller.reduce(state, action),
		}),
	});

	render(
		<Provider store={store}>
			<UserGeoLocationButton />
		</Provider>,
	);

	return screen.getByRole("button", {name: "jump to your location"});
}

beforeEach(() => {
	setDocumentLanguage("en");
	geolocation.getCurrentPosition.mockReset();
	vi.mocked(announceStatus).mockClear();
});

afterEach(cleanup);

describe("UserGeoLocationButton", () => {
	it("shows and announces why a click could not locate the user", async () => {
		deny();
		const button = renderButton();

		expect(screen.queryByText(BLOCKED)).toBeNull();

		fireEvent.click(button);

		const message = await screen.findByText(BLOCKED);
		expect(message.closest(".ms3-async-status--overlay")).toBeTruthy();
		expect(button.className).toContain(
			"ms3-map-overlay__button--geo-location--error",
		);
		expect(announceStatus).toHaveBeenLastCalledWith(BLOCKED);
		// The card is visual only, so the reason is not announced twice.
		expect(screen.queryByRole("alert")).toBeNull();
	});

	it("shows the reason beside the button, not in the column of controls", async () => {
		deny();
		const button = renderButton();
		const row = button.parentElement;
		button.focus();

		fireEvent.click(button);

		const message = await screen.findByText(BLOCKED);
		expect(row?.className).toBe("ms3-map-overlay__button-row");
		expect(
			message.closest(".ms3-map-overlay__button-notice")?.parentElement,
		).toBe(row);
		// The same element, so it keeps the focus.
		expect(document.activeElement).toBe(button);
	});

	it("can be dismissed and comes back on the next failed click", async () => {
		deny();
		const button = renderButton();

		fireEvent.click(button);
		await screen.findByText(BLOCKED);
		fireEvent.click(screen.getByRole("button", {name: "close"}));
		expect(screen.queryByText(BLOCKED)).toBeNull();

		fireEvent.click(button);
		expect(await screen.findByText(BLOCKED)).toBeTruthy();
	});

	it("clears the message once a later request succeeds", async () => {
		deny();
		const button = renderButton();

		fireEvent.click(button);
		await screen.findByText(BLOCKED);

		allow();
		fireEvent.click(button);

		await waitFor(() =>
			expect(button.className).not.toContain("geo-location--error"),
		);
		expect(screen.queryByText(BLOCKED)).toBeNull();
	});
});
