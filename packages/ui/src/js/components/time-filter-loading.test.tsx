import {Provider} from "react-redux";

import {act, cleanup, fireEvent, render, screen} from "@testing-library/react";
import {afterEach, expect, it, vi} from "vitest";

import {TIME_FILTER} from "../config/constants/controllers";

const calendars = () => document.querySelectorAll(".flatpickr-calendar");
const field = (name: "von" | "bis") =>
	screen.getByRole<HTMLInputElement>("textbox", {name});
const type = (name: "von" | "bis", value: string) =>
	fireEvent.change(field(name), {target: {value}});

/** The filter as on a fresh page, before its calendars are loaded. */
async function renderFilter({
	fromDate = null as string | null,
	native = false,
} = {}) {
	vi.resetModules();
	const {createMapsightStore} = await import("@mapsight/core");
	const {FilterController} =
		await import("@mapsight/core/lib/filter/controller");
	const {FutureFlagsContext} = await import("../future/context");
	const {default: TimeFilter} = await import("./time-filter");
	const store = createMapsightStore(
		{[TIME_FILTER]: new FilterController(TIME_FILTER, (all) => all)},
		{},
		{[TIME_FILTER]: {options: {fromDate, toDate: null}}},
	);
	render(
		<Provider store={store}>
			<FutureFlagsContext.Provider value={{v8_nativeTimeFilter: native}}>
				<TimeFilter />
			</FutureFlagsContext.Provider>
		</Provider>,
	);
	return () =>
		(store.getState() as Record<string, {options: unknown}>)[TIME_FILTER]!
			.options;
}

/** Holds the code of the calendars back until `arrive` is called. */
function holdCalendars() {
	const {promise, resolve} = Promise.withResolvers<void>();
	const requested = vi.fn();
	vi.doMock("./time-filter-date-pickers", async (importOriginal) => {
		requested();
		await promise;
		return importOriginal();
	});
	const arrive = () =>
		act(async () => {
			resolve();
			await vi.dynamicImportSettled();
		});
	return {arrive, requested};
}

afterEach(() => {
	cleanup();
	vi.doUnmock("./time-filter-date-pickers");
	vi.restoreAllMocks();
});

it("keeps dates typed before the calendars were there and limits them", async () => {
	const {arrive} = holdCalendars();
	const options = await renderFilter({fromDate: "2026-05-05T00:00:00.000Z"});
	expect(field("von").value).toBe("05.05.2026");
	expect(calendars()).toHaveLength(0);

	type("bis", "10.05.2026");
	await arrive();
	expect(calendars()).toHaveLength(2);
	expect(field("von").value).toBe("05.05.2026");
	expect(field("bis").value).toBe("10.05.2026");
	expect(field("von")).toHaveProperty(
		"_flatpickr.config.maxDate",
		new Date(2026, 4, 10),
	);

	fireEvent.click(screen.getByRole("button", {name: "anzeigen"}));
	expect(options()).toEqual({
		fromDate: "2026-05-05T00:00:00.000Z",
		toDate: "2026-05-10T00:00:00.000Z",
	});
});

it("leaves the fields alone while a date is typed", async () => {
	const {arrive} = holdCalendars();
	await renderFilter({fromDate: "2026-05-05T00:00:00.000Z"});
	field("bis").focus();
	type("bis", "21.05.20");
	await arrive();
	expect(field("bis").value).toBe("21.05.20");
	expect(field("bis").readOnly).toBe(false);

	// complete, but the visitor may still want to correct it
	type("bis", "21.05.2026");
	expect(calendars()).toHaveLength(0);

	field("von").focus();
	expect(calendars()).toHaveLength(2);
	expect(field("von")).toHaveProperty("_flatpickr.isOpen", true);
	expect(field("von").value).toBe("05.05.2026");
	expect(field("bis").value).toBe("21.05.2026");
});

it.each([
	["incomplete", "21.05.", "21.05.2026"],
	["before the other one", "04.05.2026", "06.05.2026"],
])(
	"keeps a date that is %s and adds the calendars once it is right",
	async (_name, wrong, right) => {
		const {arrive} = holdCalendars();
		await renderFilter({fromDate: "2026-05-05T00:00:00.000Z"});
		field("bis").focus();
		type("bis", wrong);
		field("bis").blur();
		await arrive();
		expect(field("bis").value).toBe(wrong);
		expect(calendars()).toHaveLength(0);

		field("bis").focus();
		type("bis", right);
		field("bis").blur();
		expect(calendars()).toHaveLength(2);
		expect(field("bis").value).toBe(right);
	},
);

it("opens the calendar of the field in use when it arrives", async () => {
	const {arrive} = holdCalendars();
	await renderFilter();
	field("bis").focus();
	await arrive();
	expect(document.activeElement).toBe(field("bis"));
	expect(field("bis")).toHaveProperty("_flatpickr.isOpen", true);
	expect(field("von")).toHaveProperty("_flatpickr.isOpen", false);
});

it("filters with typed dates if the calendars cannot be loaded", async () => {
	const log = vi.spyOn(console, "error").mockImplementation(() => {});
	vi.doMock("./time-filter-date-pickers", () => {
		throw new TypeError("Failed to fetch");
	});
	const options = await renderFilter();
	await vi.waitFor(() => expect(log).toHaveBeenCalledOnce());

	type("von", "5.5.2026");
	type("bis", "10.5.2026");
	fireEvent.click(screen.getByRole("button", {name: "anzeigen"}));
	expect(options()).toEqual({
		fromDate: "2026-05-05T00:00:00.000Z",
		toDate: "2026-05-10T00:00:00.000Z",
	});
	expect(field("von").value).toBe("05.05.2026");

	fireEvent.click(screen.getByRole("button", {name: "zurücksetzen"}));
	expect(options()).toEqual({fromDate: null, toDate: null});
	expect(field("von").value).toBe("");

	// not submitted, so that the state does not change
	type("von", "5.5.2026");
	fireEvent.click(screen.getByRole("button", {name: "zurücksetzen"}));
	expect(field("von").value).toBe("");
	expect(log).toHaveBeenCalledOnce();
});

it("does not load the calendars with v8_nativeTimeFilter", async () => {
	const {arrive, requested} = holdCalendars();
	await renderFilter({native: true});
	await arrive();
	expect(screen.getByLabelText("von").getAttribute("type")).toBe("date");
	expect(requested).not.toHaveBeenCalled();
});
