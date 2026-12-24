import {Provider} from "react-redux";

import {configureStore} from "@reduxjs/toolkit";
import {act, cleanup, fireEvent, render, screen} from "@testing-library/react";
import type {Instance} from "flatpickr/dist/types/instance";
import {afterEach, describe, expect, it, vi} from "vitest";

import {STATE_PATH_KEY} from "@mapsight/core/lib/base/actions";
import {baseReducer} from "@mapsight/core/lib/base/reducer";
import {mergeFilterOptions} from "@mapsight/core/lib/filter/actions";
import type {Action} from "@mapsight/core/types";

import {TIME_FILTER} from "../config/constants/controllers";
import {setDocumentLanguage} from "../helpers/i18n";
import TimeFilter from "./time-filter";

type TimeFilterSlice = {
	options?: {fromDate?: string | null; toDate?: string | null};
	fromDate?: string | null;
	toDate?: string | null;
};

type TestState = {
	[TIME_FILTER]?: TimeFilterSlice;
};

type FlatpickrInput = HTMLInputElement & {_flatpickr?: Instance};

function createTestStore(initialState: TestState = {}) {
	return configureStore({
		reducer: (state: TestState = initialState, action: Action) => {
			const metaPath = action.meta?.[STATE_PATH_KEY];
			return metaPath
				? baseReducer<TestState, Action>(state, {
						...action,
						path: metaPath,
					})
				: state;
		},
	});
}

function waitForCalendars() {
	return vi.waitFor(() =>
		expect(document.querySelectorAll(".flatpickr-calendar")).toHaveLength(
			2,
		),
	);
}

afterEach(() => {
	cleanup();
	setDocumentLanguage("de");
	vi.restoreAllMocks();
});

describe("TimeFilter", () => {
	it("reads fromDate and toDate from state[TIME_FILTER].options and zero-pads single-digit days", () => {
		const store = createTestStore({
			[TIME_FILTER]: {
				options: {
					fromDate: "2026-05-05T00:00:00.000Z",
					toDate: "2026-05-10T00:00:00.000Z",
				},
			},
		});

		render(
			<Provider store={store}>
				<TimeFilter />
			</Provider>,
		);

		const fromInput = screen.getByRole<HTMLInputElement>("textbox", {
			name: "von",
		});
		const toInput = screen.getByRole<HTMLInputElement>("textbox", {
			name: "bis",
		});

		expect(fromInput.value).toBe("05.05.2026");
		expect(toInput.value).toBe("10.05.2026");
	});

	it("prefers options over legacy flat state even when options dates are reset to null", () => {
		const store = createTestStore({
			[TIME_FILTER]: {
				fromDate: "2026-05-01T00:00:00.000Z",
				toDate: "2026-05-02T00:00:00.000Z",
				options: {
					fromDate: null,
					toDate: null,
				},
			},
		});

		render(
			<Provider store={store}>
				<TimeFilter />
			</Provider>,
		);

		expect(
			screen.getByRole<HTMLInputElement>("textbox", {name: "von"}).value,
		).toBe("");
		expect(
			screen.getByRole<HTMLInputElement>("textbox", {name: "bis"}).value,
		).toBe("");
	});

	it("destroys both flatpickr instances on unmount", async () => {
		const store = createTestStore();

		const {unmount} = render(
			<Provider store={store}>
				<TimeFilter />
			</Provider>,
		);
		await waitForCalendars();

		const fromInput = screen.getByRole<FlatpickrInput>("textbox", {
			name: "von",
		});
		const toInput = screen.getByRole<FlatpickrInput>("textbox", {
			name: "bis",
		});

		expect(fromInput._flatpickr).toBeDefined();
		expect(toInput._flatpickr).toBeDefined();
		const destroyFrom = vi.spyOn(fromInput._flatpickr!, "destroy");
		const destroyTo = vi.spyOn(toInput._flatpickr!, "destroy");

		unmount();

		expect(destroyFrom).toHaveBeenCalledTimes(1);
		expect(destroyTo).toHaveBeenCalledTimes(1);
		expect(document.querySelectorAll(".flatpickr-calendar").length).toBe(0);
	});

	it("submits UTC ISO dates through mergeFilterOptions and round-trips without a timezone day shift", () => {
		const store = createTestStore();

		const {unmount} = render(
			<Provider store={store}>
				<TimeFilter />
			</Provider>,
		);

		const fromInput = screen.getByRole<HTMLInputElement>("textbox", {
			name: "von",
		});
		const toInput = screen.getByRole<HTMLInputElement>("textbox", {
			name: "bis",
		});

		fireEvent.change(fromInput, {target: {value: "05.05.2026"}});
		fireEvent.change(toInput, {target: {value: "10.05.2026"}});
		fireEvent.submit(fromInput.closest("form")!);

		expect(store.getState()[TIME_FILTER]?.options).toEqual({
			fromDate: "2026-05-05T00:00:00.000Z",
			toDate: "2026-05-10T00:00:00.000Z",
		});

		unmount();

		render(
			<Provider store={store}>
				<TimeFilter />
			</Provider>,
		);

		expect(
			screen.getByRole<HTMLInputElement>("textbox", {name: "von"}).value,
		).toBe("05.05.2026");
		expect(
			screen.getByRole<HTMLInputElement>("textbox", {name: "bis"}).value,
		).toBe("10.05.2026");
	});

	it("assigns unique input ids across multiple rendered TimeFilter instances", () => {
		const store = createTestStore();

		render(
			<Provider store={store}>
				<TimeFilter />
				<TimeFilter />
			</Provider>,
		);

		const fromInputs = screen.getAllByRole("textbox", {name: "von"});
		const toInputs = screen.getAllByRole("textbox", {name: "bis"});

		expect(fromInputs).toHaveLength(2);
		expect(toInputs).toHaveLength(2);

		const ids = [...fromInputs, ...toInputs].map((el) => el.id);
		expect(ids.every((id) => id.length > 0)).toBe(true);
		expect(new Set(ids).size).toBe(4);
	});

	it("provides accessible translated labels for both inputs and hides the dash separator", () => {
		setDocumentLanguage("en");
		const store = createTestStore();

		const {container} = render(
			<Provider store={store}>
				<TimeFilter />
			</Provider>,
		);

		const fromInput = screen.getByRole("textbox", {name: "from"});
		const toInput = screen.getByRole("textbox", {name: "to"});
		expect(fromInput).toBeTruthy();
		expect(toInput).toBeTruthy();

		const separator = container.querySelector('[aria-hidden="true"]');
		expect(separator?.textContent).toBe("-");
	});

	it("clears filter options on reset", () => {
		const store = createTestStore({
			[TIME_FILTER]: {
				options: {
					fromDate: "2026-05-05T00:00:00.000Z",
					toDate: "2026-05-10T00:00:00.000Z",
				},
			},
		});

		render(
			<Provider store={store}>
				<TimeFilter />
			</Provider>,
		);

		fireEvent.click(screen.getByRole("button", {name: "zurücksetzen"}));

		expect(store.getState()[TIME_FILTER]?.options).toEqual({
			fromDate: null,
			toDate: null,
		});
	});

	it("initializes flatpickr minDate/maxDate constraints from initial Redux dates", async () => {
		const store = createTestStore({
			[TIME_FILTER]: {
				options: {
					fromDate: "2026-05-05T00:00:00.000Z",
					toDate: "2026-05-10T00:00:00.000Z",
				},
			},
		});

		render(
			<Provider store={store}>
				<TimeFilter />
			</Provider>,
		);
		await waitForCalendars();

		const fromInput = screen.getByRole<FlatpickrInput>("textbox", {
			name: "von",
		});
		const toInput = screen.getByRole<FlatpickrInput>("textbox", {
			name: "bis",
		});

		const fromMax = fromInput._flatpickr?.config.maxDate;
		const toMin = toInput._flatpickr?.config.minDate;
		expect(fromMax).toBeInstanceOf(Date);
		expect(toMin).toBeInstanceOf(Date);
		expect(fromMax?.getFullYear()).toBe(2026);
		expect(fromMax?.getMonth()).toBe(4);
		expect(fromMax?.getDate()).toBe(10);
		expect(toMin?.getFullYear()).toBe(2026);
		expect(toMin?.getMonth()).toBe(4);
		expect(toMin?.getDate()).toBe(5);
	});

	it("synchronizes mounted inputs, flatpickr selections, and constraints on external Redux updates and resets", async () => {
		const store = createTestStore({
			[TIME_FILTER]: {
				options: {
					fromDate: "2026-05-05T00:00:00.000Z",
					toDate: "2026-05-10T00:00:00.000Z",
				},
			},
		});

		render(
			<Provider store={store}>
				<TimeFilter />
			</Provider>,
		);
		await waitForCalendars();

		const fromInput = screen.getByRole<FlatpickrInput>("textbox", {
			name: "von",
		});
		const toInput = screen.getByRole<FlatpickrInput>("textbox", {
			name: "bis",
		});

		expect(fromInput.value).toBe("05.05.2026");
		expect(toInput.value).toBe("10.05.2026");

		// External update moving the entire range past the previous maxDate
		act(() => {
			store.dispatch(
				mergeFilterOptions(TIME_FILTER, {
					fromDate: "2026-06-01T00:00:00.000Z",
					toDate: "2026-06-15T00:00:00.000Z",
				}),
			);
		});

		expect(fromInput.value).toBe("01.06.2026");
		expect(toInput.value).toBe("15.06.2026");
		expect(fromInput._flatpickr?.selectedDates[0]?.getFullYear()).toBe(
			2026,
		);
		expect(fromInput._flatpickr?.selectedDates[0]?.getMonth()).toBe(5);
		expect(fromInput._flatpickr?.selectedDates[0]?.getDate()).toBe(1);
		expect(toInput._flatpickr?.selectedDates[0]?.getDate()).toBe(15);
		expect(fromInput._flatpickr?.config.maxDate?.getMonth()).toBe(5);
		expect(fromInput._flatpickr?.config.maxDate?.getDate()).toBe(15);
		expect(toInput._flatpickr?.config.minDate?.getMonth()).toBe(5);
		expect(toInput._flatpickr?.config.minDate?.getDate()).toBe(1);

		// External reset to null clears displayed inputs, flatpickr state, and constraints
		act(() => {
			store.dispatch(
				mergeFilterOptions(TIME_FILTER, {
					fromDate: null,
					toDate: null,
				}),
			);
		});

		expect(fromInput.value).toBe("");
		expect(toInput.value).toBe("");
		expect(fromInput._flatpickr?.selectedDates).toHaveLength(0);
		expect(toInput._flatpickr?.selectedDates).toHaveLength(0);
		expect(fromInput._flatpickr?.config.maxDate).toBeUndefined();
		expect(toInput._flatpickr?.config.minDate).toBeUndefined();

		// Submitting after external reset dispatches null rather than stale dates
		fireEvent.submit(fromInput.closest("form")!);
		expect(store.getState()[TIME_FILTER]?.options).toEqual({
			fromDate: null,
			toDate: null,
		});
	});
});
