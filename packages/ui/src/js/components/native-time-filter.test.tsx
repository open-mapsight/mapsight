import {Provider} from "react-redux";

import {configureStore} from "@reduxjs/toolkit";
import {act, cleanup, fireEvent, render, screen} from "@testing-library/react";
import {afterEach, describe, expect, it, vi} from "vitest";

import {STATE_PATH_KEY} from "@mapsight/core/lib/base/actions";
import {baseReducer} from "@mapsight/core/lib/base/reducer";
import {mergeFilterOptions} from "@mapsight/core/lib/filter/actions";
import type {Action, Feature} from "@mapsight/core/types";

import {TIME_FILTER} from "../config/constants/controllers";
import timeFilter from "../filters/time-filter";
import {FutureFlagsContext} from "../future/context";
import {setDocumentLanguage} from "../helpers/i18n";
import TimeFilter from "./time-filter";

function NativeFilter() {
	return (
		<FutureFlagsContext.Provider value={{v8_nativeTimeFilter: true}}>
			<TimeFilter />
		</FutureFlagsContext.Provider>
	);
}

type TimeFilterSlice = {
	options?: {fromDate?: string | null; toDate?: string | null};
	fromDate?: string | null;
	toDate?: string | null;
};

type TestState = {
	[TIME_FILTER]?: TimeFilterSlice;
};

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

afterEach(() => {
	cleanup();
	setDocumentLanguage("de");
	vi.restoreAllMocks();
});

describe("TimeFilter", () => {
	it("reads fromDate and toDate from state[TIME_FILTER].options and shows them as dates", () => {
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
				<NativeFilter />
			</Provider>,
		);

		const fromInput = screen.getByLabelText<HTMLInputElement>("von");
		const toInput = screen.getByLabelText<HTMLInputElement>("bis");

		expect(fromInput.value).toBe("2026-05-05");
		expect(toInput.value).toBe("2026-05-10");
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
				<NativeFilter />
			</Provider>,
		);

		expect(screen.getByLabelText<HTMLInputElement>("von").value).toBe("");
		expect(screen.getByLabelText<HTMLInputElement>("bis").value).toBe("");
	});

	it("submits UTC ISO dates through mergeFilterOptions and round-trips without a timezone day shift", () => {
		const store = createTestStore();

		const {unmount} = render(
			<Provider store={store}>
				<NativeFilter />
			</Provider>,
		);

		const fromInput = screen.getByLabelText<HTMLInputElement>("von");
		const toInput = screen.getByLabelText<HTMLInputElement>("bis");

		fireEvent.change(fromInput, {target: {value: "2026-05-05"}});
		fireEvent.change(toInput, {target: {value: "2026-05-10"}});
		fireEvent.submit(fromInput.closest("form")!);

		expect(store.getState()[TIME_FILTER]?.options).toEqual({
			fromDate: "2026-05-05T00:00:00.000Z",
			toDate: "2026-05-10T23:59:59.999Z",
		});

		unmount();

		render(
			<Provider store={store}>
				<NativeFilter />
			</Provider>,
		);

		expect(screen.getByLabelText<HTMLInputElement>("von").value).toBe(
			"2026-05-05",
		);
		expect(screen.getByLabelText<HTMLInputElement>("bis").value).toBe(
			"2026-05-10",
		);
	});

	it("assigns unique input ids across multiple rendered TimeFilter instances", () => {
		const store = createTestStore();

		render(
			<Provider store={store}>
				<NativeFilter />
				<NativeFilter />
			</Provider>,
		);

		const fromInputs = screen.getAllByLabelText("von");
		const toInputs = screen.getAllByLabelText("bis");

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
				<NativeFilter />
			</Provider>,
		);

		const fromInput = screen.getByLabelText("from");
		const toInput = screen.getByLabelText("to");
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
				<NativeFilter />
			</Provider>,
		);

		const from = screen.getByLabelText<HTMLInputElement>("von");
		fireEvent.change(from, {target: {value: "2026-05-06"}});
		fireEvent.click(screen.getByRole("button", {name: "zurücksetzen"}));

		expect(from.value).toBe("");
		expect(screen.getByLabelText<HTMLInputElement>("bis").value).toBe("");
		expect(store.getState()[TIME_FILTER]?.options).toEqual({
			fromDate: null,
			toDate: null,
		});
	});

	it("does not accept incomplete dates or a range that ends before it starts", () => {
		render(
			<Provider store={createTestStore()}>
				<NativeFilter />
			</Provider>,
		);
		const from = screen.getByLabelText<HTMLInputElement>("von");
		const to = screen.getByLabelText<HTMLInputElement>("bis");
		const form = from.form!;

		// The browser asks for a complete date and shows its own message.
		expect(from.type).toBe("date");
		expect(form.noValidate).toBe(false);

		fireEvent.change(to, {target: {value: "2026-05-10"}});
		fireEvent.change(from, {target: {value: "2026-05-11"}});
		expect(from.max).toBe("2026-05-10");
		expect(to.min).toBe("2026-05-11");
		expect(form.checkValidity()).toBe(false);

		fireEvent.change(from, {target: {value: "2026-05-10"}});
		expect(form.checkValidity()).toBe(true);
	});

	it("finds an event on the last day of the range", () => {
		const store = createTestStore();
		render(
			<Provider store={store}>
				<NativeFilter />
			</Provider>,
		);
		const from = screen.getByLabelText<HTMLInputElement>("von");
		const to = screen.getByLabelText<HTMLInputElement>("bis");
		fireEvent.change(from, {target: {value: "2026-05-10"}});
		fireEvent.change(to, {target: {value: "2026-05-10"}});
		fireEvent.submit(from.form!);

		const event = (id: string, start: string, end: string) =>
			({id, when: {start, end}}) as unknown as Feature;
		const features = [
			event("before", "2026-05-09T10:00:00Z", "2026-05-09T12:00:00Z"),
			event("on the day", "2026-05-10T10:00:00Z", "2026-05-10T12:00:00Z"),
			event("after", "2026-05-11T10:00:00Z", "2026-05-11T12:00:00Z"),
		];
		expect(
			timeFilter(features, store.getState()[TIME_FILTER], "events").map(
				(feature) => feature.id,
			),
		).toEqual(["on the day"]);
	});

	it("follows changes and resets that come from elsewhere", () => {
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
				<NativeFilter />
			</Provider>,
		);
		const from = screen.getByLabelText<HTMLInputElement>("von");
		const to = screen.getByLabelText<HTMLInputElement>("bis");
		const update = (options: TimeFilterSlice["options"]) =>
			act(() => {
				store.dispatch(mergeFilterOptions(TIME_FILTER, options!));
			});

		update({
			fromDate: "2026-06-01T00:00:00.000Z",
			toDate: "2026-06-15T00:00:00.000Z",
		});
		expect([from.value, from.max]).toEqual(["2026-06-01", "2026-06-15"]);
		expect([to.value, to.min]).toEqual(["2026-06-15", "2026-06-01"]);

		update({fromDate: null, toDate: null});
		expect([from.value, from.max]).toEqual(["", ""]);
		expect([to.value, to.min]).toEqual(["", ""]);

		// Submitting now must not bring the old dates back.
		fireEvent.submit(from.form!);
		expect(store.getState()[TIME_FILTER]?.options).toEqual({
			fromDate: null,
			toDate: null,
		});
	});
});
