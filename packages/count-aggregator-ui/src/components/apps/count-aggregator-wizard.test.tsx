import type {ReactElement} from "react";

import type {
	CountAggregatorClient,
	StationListResponse,
	TimeSeriesMapResponse,
} from "@mapsight/count-aggregator-api";
import type * as CountAggregatorApi from "@mapsight/count-aggregator-api";
import {QueryClient, QueryClientProvider} from "@tanstack/react-query";
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {CountAggregatorProvider} from "../../context/count-aggregator-provider.js";
import {CountAggregatorRoot} from "../../context/count-aggregator-root.js";
import {
	dateToYmd,
	getFirstDayOfLastYear,
	getFirstDayOfMonth,
	getLastDayOfLastYear,
	getLastDayOfMonth,
} from "../../lib/dates.js";
import type {CountAggregatorConfig} from "../../types/index.js";
import type * as TimeSeriesChartModule from "../charts/time-series-chart.js";
import {CountAggregatorWizard} from "./count-aggregator-wizard.js";

const mocks = vi.hoisted(() => {
	const mockClient = {} as CountAggregatorClient;
	return {
		mockClient,
		createCountAggregatorClient: vi.fn(() => mockClient),
		listStations: vi.fn(),
		getValues: vi.fn(),
		getRawValues: vi.fn(),
	};
});

vi.mock("@mapsight/count-aggregator-api", async (importActual) => {
	const actual = await importActual<typeof CountAggregatorApi>();

	return {
		...actual,
		createCountAggregatorClient: mocks.createCountAggregatorClient,
		listStations: mocks.listStations,
		getValues: mocks.getValues,
		getRawValues: mocks.getRawValues,
	};
});

vi.mock("../charts/time-series-chart.js", async (importActual) => {
	const actual = await importActual<typeof TimeSeriesChartModule>();

	return {
		...actual,
		TimeSeriesChart({
			type,
			selectedStationIds,
		}: {
			type: string;
			selectedStationIds: readonly number[];
		}) {
			return (
				<div
					data-testid="time-series-chart"
					data-chart-type={type}
					data-station-ids={selectedStationIds.join(",")}
				/>
			);
		},
	};
});

vi.mock("react-flatpickr", () => ({
	default: function MockFlatpickr({
		value,
		onChange,
	}: {
		value: Date;
		onChange: (dates: Date[]) => void;
	}): ReactElement {
		const formatted = [
			value.getFullYear(),
			String(value.getMonth() + 1).padStart(2, "0"),
			String(value.getDate()).padStart(2, "0"),
		].join("-");

		return (
			<input
				type="date"
				value={formatted}
				onChange={(event) => {
					const [year, month, day] = event.target.value
						.split("-")
						.map(Number);
					if (year && month && day) {
						onChange([new Date(year, month - 1, day)]);
					}
				}}
			/>
		);
	},
}));

const apiBaseUrl = "/mock/msp/public/count-aggregator";

const wizardConfig: CountAggregatorConfig = {
	locale: "en",
	apps: {
		bicycleSensorTotal: {
			id: "bicycleSensorTotal",
			apiBaseUrl,
			stationType: "bicycleSensorTotal",
			uiVariant: "stepped",
			defaultMetric: "sum",
			defaultResolution: "daily",
			defaultChartType: "area",
			resolutions: ["hourly", "daily"],
			features: {
				resolutionSelect: true,
				rawValues: false,
				chartTypeSelect: true,
				export: true,
			},
		},
		waterLevelSurface: {
			id: "waterLevelSurface",
			apiBaseUrl,
			stationType: "waterLevelSurface",
			uiVariant: "stepped",
			defaultMetric: "mean",
			defaultResolution: "hourly",
			defaultChartType: "line",
			resolutions: ["15min", "hourly", "daily"],
			features: {
				resolutionSelect: true,
				rawValues: false,
				chartTypeSelect: true,
				export: true,
			},
		},
		singlePageApp: {
			id: "singlePageApp",
			apiBaseUrl,
			stationType: "bicycleSensorTotal",
			uiVariant: "single-page",
			defaultMetric: "sum",
			defaultResolution: "daily",
			resolutions: ["hourly", "daily"],
			features: {
				resolutionSelect: true,
				chartTypeSelect: true,
				export: true,
			},
		},
		eventsApp: {
			id: "eventsApp",
			apiBaseUrl,
			stationType: "bicycleSensorTotal",
			uiVariant: "single-page",
			defaultMetric: "sum",
			defaultResolution: "daily",
			resolutions: ["daily"],
			features: {
				events: true,
			},
			endpoints: {
				events: "/mock/events",
			},
		},
	},
	links: {
		calendarUrl: (dateYmd) => `/calendar/${dateYmd}`,
		eventUrl: (dateYmd, eventId) => `/calendar/${dateYmd}/${eventId}`,
	},
};

const bicycleStations: StationListResponse = {
	data: [
		{
			id: 150,
			type: "bicycleSensorTotal",
			origin_id: "bike-150",
			name: "Bike Counter 150",
			status: null,
			label: "Bike Counter 150",
			hasData: true,
			lastDataAt: "2026-06-10 22:00:00",
		},
	],
};

const waterStations: StationListResponse = {
	data: [
		{
			id: 250,
			type: "waterLevelSurface",
			origin_id: "water-250",
			name: "Water Gauge 250",
			status: null,
			label: "Water Gauge 250",
			hasData: true,
			lastDataAt: "2026-06-10 22:00:00",
		},
	],
};

const bicycleValues: TimeSeriesMapResponse = {
	"150": {
		id: 150,
		fromDateTime: "2026-06-01 00:00:00",
		toDateTime: "2026-06-02 00:00:00",
		lastDateTime: "2026-06-02 00:00:00",
		resolution: "daily",
		stationId: "bike-150",
		values: [{datetime: "2026-06-01 00:00:00", value: 42}],
	},
};

function renderWithProviders(ui: ReactElement) {
	const queryClient = new QueryClient({
		defaultOptions: {queries: {retry: false}},
	});

	return render(
		<QueryClientProvider client={queryClient}>
			<CountAggregatorProvider config={wizardConfig}>
				<CountAggregatorRoot>{ui}</CountAggregatorRoot>
			</CountAggregatorProvider>
		</QueryClientProvider>,
	);
}

describe("CountAggregatorWizard", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.listStations.mockImplementation(
			(_client: unknown, stationType: string) =>
				Promise.resolve(
					stationType === "waterLevelSurface"
						? waterStations
						: bicycleStations,
				),
		);
		mocks.getValues.mockResolvedValue(bicycleValues);
		mocks.getRawValues.mockResolvedValue({});
	});

	afterEach(() => {
		cleanup();
	});

	it("resets selected stations, resolution, date selection, and step when appId changes", async () => {
		const queryClient = new QueryClient({
			defaultOptions: {queries: {retry: false}},
		});

		const {rerender} = render(
			<QueryClientProvider client={queryClient}>
				<CountAggregatorProvider config={wizardConfig}>
					<CountAggregatorRoot>
						<CountAggregatorWizard appId="bicycleSensorTotal" />
					</CountAggregatorRoot>
				</CountAggregatorProvider>
			</QueryClientProvider>,
		);

		await waitFor(() =>
			expect(screen.queryByText(/Loading stations/)).toBeNull(),
		);

		// Select all stations, change resolution to Hour, pick Last year date preset, and advance to step 2.
		fireEvent.click(screen.getByRole("button", {name: "Add all"}));
		fireEvent.click(screen.getByLabelText("Hour"));
		expect(screen.getByLabelText<HTMLInputElement>("Hour").checked).toBe(
			true,
		);
		fireEvent.click(screen.getByRole("button", {name: "Last year"}));
		const lastYearDates = screen
			.getAllByDisplayValue(/^\d{4}-\d{2}-\d{2}$/)
			.map((input) => (input as HTMLInputElement).value);
		expect(lastYearDates).toEqual([
			dateToYmd(getFirstDayOfLastYear()),
			dateToYmd(getLastDayOfLastYear()),
		]);
		fireEvent.click(screen.getByRole("button", {name: "Next"}));

		await waitFor(() =>
			expect(screen.getByTestId("time-series-chart")).toBeTruthy(),
		);
		expect(
			screen
				.getByTestId("time-series-chart")
				.getAttribute("data-station-ids"),
		).toBe("150");

		// Switch appId -> must reset back to step 1 with new app defaults and empty station selection.
		rerender(
			<QueryClientProvider client={queryClient}>
				<CountAggregatorProvider config={wizardConfig}>
					<CountAggregatorRoot>
						<CountAggregatorWizard appId="waterLevelSurface" />
					</CountAggregatorRoot>
				</CountAggregatorProvider>
			</QueryClientProvider>,
		);

		await waitFor(() =>
			expect(
				screen.getByText("1. Selection").getAttribute("aria-current"),
			).toBe("step"),
		);
		expect(screen.queryByTestId("time-series-chart")).toBeNull();
		expect(screen.getByLabelText<HTMLInputElement>("Hour").checked).toBe(
			true,
		);
		const resetDates = screen
			.getAllByDisplayValue(/^\d{4}-\d{2}-\d{2}$/)
			.map((input) => (input as HTMLInputElement).value);
		expect(resetDates).toEqual([
			dateToYmd(getFirstDayOfMonth()),
			dateToYmd(getLastDayOfMonth()),
		]);
		expect(screen.queryByText("Bike Counter 150")).toBeNull();

		// Advance to step 2 without selecting any stations -> must show no-stations validation error (no leaked station IDs).
		fireEvent.click(screen.getByRole("button", {name: "Next"}));
		expect(screen.getByRole("alert").textContent).toContain(
			"No stations selected",
		);
	});

	it("shows accessible loading and error states when loading stations or chart measurements", async () => {
		let resolveValues!: (value: TimeSeriesMapResponse) => void;
		mocks.getValues.mockReturnValueOnce(
			new Promise<TimeSeriesMapResponse>((resolve) => {
				resolveValues = resolve;
			}),
		);

		renderWithProviders(
			<CountAggregatorWizard
				appId="singlePageApp"
				initialSelectedStationIds={[150]}
			/>,
		);

		await waitFor(() => expect(mocks.getValues).toHaveBeenCalledTimes(1));

		expect(
			screen
				.getAllByRole("status")
				.some((el) => el.textContent?.includes("Loading measurements")),
		).toBe(true);
		expect(screen.queryByTestId("time-series-chart")).toBeNull();

		resolveValues(bicycleValues);

		await waitFor(() =>
			expect(screen.getByTestId("time-series-chart")).toBeTruthy(),
		);
		expect(
			screen.getByLabelText<HTMLSelectElement>(/Chart type:/).value,
		).toBe("line");
	});

	it("shows accessible error alerts when station or values requests fail and recovers on station retry", async () => {
		mocks.listStations
			.mockRejectedValueOnce(new Error("stations boom"))
			.mockResolvedValueOnce(bicycleStations);
		mocks.getValues.mockRejectedValueOnce(new Error("values boom"));

		renderWithProviders(
			<CountAggregatorWizard
				appId="singlePageApp"
				initialSelectedStationIds={[150]}
			/>,
		);

		await waitFor(() => {
			const alerts = screen.getAllByRole("alert");
			const messages = alerts.map((alert) => alert.textContent ?? "");
			expect(
				messages.some((text) =>
					text.includes("Stations could not be loaded"),
				),
			).toBe(true);
			expect(
				messages.some((text) =>
					text.includes("Measurements could not be loaded"),
				),
			).toBe(true);
		});
		expect(screen.queryByTestId("time-series-chart")).toBeNull();

		const retryButton = screen.getByRole("button", {name: "Retry"});
		expect(retryButton.getAttribute("type")).toBe("button");
		fireEvent.click(retryButton);

		await waitFor(() =>
			expect(
				screen.queryByText(/Stations could not be loaded/),
			).toBeNull(),
		);
		expect(mocks.listStations).toHaveBeenCalledTimes(2);
		expect(screen.getAllByText(/Bike Counter 150/).length).toBeGreaterThan(
			0,
		);
	});

	it("preserves cached charts and controls with a warning banner when a background refresh fails", async () => {
		mocks.getValues
			.mockResolvedValueOnce(bicycleValues)
			.mockRejectedValueOnce(new Error("background refresh boom"));

		const queryClient = new QueryClient({
			defaultOptions: {queries: {retry: false}},
		});

		render(
			<QueryClientProvider client={queryClient}>
				<CountAggregatorProvider config={wizardConfig}>
					<CountAggregatorRoot>
						<CountAggregatorWizard
							appId="singlePageApp"
							initialSelectedStationIds={[150]}
						/>
					</CountAggregatorRoot>
				</CountAggregatorProvider>
			</QueryClientProvider>,
		);

		await waitFor(() =>
			expect(screen.getByTestId("time-series-chart")).toBeTruthy(),
		);

		await queryClient.refetchQueries({
			queryKey: ["count-aggregator", "singlePageApp", "values"],
		});

		await waitFor(() =>
			expect(screen.getByRole("alert").textContent).toContain(
				"Measurements could not be loaded",
			),
		);
		expect(screen.getByTestId("time-series-chart")).toBeTruthy();
		expect(screen.getByLabelText(/Chart type:/)).toBeTruthy();
	});

	it("does not query traffic events when the date range is inverted", async () => {
		const fetchMock = vi.fn<
			(input: string | URL | Request) => Promise<Response>
		>(() =>
			Promise.resolve(
				new Response(JSON.stringify({manualEvents: []}), {
					status: 200,
					headers: {"Content-Type": "application/json"},
				}),
			),
		);
		vi.stubGlobal("fetch", fetchMock);

		try {
			renderWithProviders(
				<CountAggregatorWizard
					appId="eventsApp"
					initialSelectedStationIds={[150]}
				/>,
			);

			await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

			const dateInputs =
				screen.getAllByDisplayValue(/^\d{4}-\d{2}-\d{2}$/);
			fireEvent.change(dateInputs[0]!, {target: {value: "2026-06-10"}});
			fireEvent.change(dateInputs[1]!, {target: {value: "2026-06-01"}});

			await waitFor(() =>
				expect(screen.getByRole("alert").textContent).toContain(
					"end date is before the start date",
				),
			);
			expect(
				screen.queryByText(/Traffic events in the selected period/),
			).toBeNull();
			expect(
				fetchMock.mock.calls.some(([input]) => {
					const url =
						typeof input === "string"
							? input
							: input instanceof URL
								? input.href
								: input.url;
					return url.includes("2026-06-10/2026-06-01");
				}),
			).toBe(false);
		} finally {
			vi.unstubAllGlobals();
		}
	});

	it("sets aria-current='step' on the active step and manages focus when changing steps", async () => {
		renderWithProviders(
			<CountAggregatorWizard
				appId="bicycleSensorTotal"
				initialSelectedStationIds={[150]}
			/>,
		);

		await waitFor(() => expect(mocks.listStations).toHaveBeenCalled());

		const initialFocus = document.activeElement;
		expect(
			screen.getByText("1. Selection").getAttribute("aria-current"),
		).toBe("step");
		expect(
			screen
				.getByText("2. Chart & download")
				.getAttribute("aria-current"),
		).toBeNull();
		// Does not steal focus on initial mount.
		expect(document.activeElement).toBe(initialFocus);

		fireEvent.click(screen.getByRole("button", {name: "Next"}));

		await waitFor(() =>
			expect(screen.getByTestId("time-series-chart")).toBeTruthy(),
		);
		expect(
			screen
				.getByText("2. Chart & download")
				.getAttribute("aria-current"),
		).toBe("step");
		expect(
			screen
				.getByRole("button", {name: "1. Selection"})
				.getAttribute("aria-current"),
		).toBeNull();
		expect(document.activeElement?.tagName).toBe("FORM");
		expect(document.activeElement?.getAttribute("aria-labelledby")).toBe(
			screen.getByText("2. Chart & download").id,
		);

		fireEvent.click(screen.getByRole("button", {name: "1. Selection"}));

		expect(
			screen.getByText("1. Selection").getAttribute("aria-current"),
		).toBe("step");
		expect(document.activeElement?.tagName).toBe("FORM");
		expect(document.activeElement?.getAttribute("aria-labelledby")).toBe(
			screen.getByText("1. Selection").id,
		);
	});

	it("generates unique IDs and radio group names across multiple wizard instances", async () => {
		const queryClient = new QueryClient({
			defaultOptions: {queries: {retry: false}},
		});

		const {container} = render(
			<QueryClientProvider client={queryClient}>
				<CountAggregatorProvider config={wizardConfig}>
					<CountAggregatorRoot>
						<CountAggregatorWizard
							appId="singlePageApp"
							initialSelectedStationIds={[150]}
						/>
					</CountAggregatorRoot>
					<CountAggregatorRoot>
						<CountAggregatorWizard
							appId="singlePageApp"
							initialSelectedStationIds={[150]}
						/>
					</CountAggregatorRoot>
				</CountAggregatorProvider>
			</QueryClientProvider>,
		);

		await waitFor(() =>
			expect(screen.getAllByTestId("time-series-chart")).toHaveLength(2),
		);

		const elementsWithIds = Array.from(container.querySelectorAll("[id]"));
		const ids = elementsWithIds.map((el) => el.id);
		expect(ids.length).toBeGreaterThan(0);
		expect(new Set(ids).size).toBe(ids.length);

		const radioInputs = Array.from(
			container.querySelectorAll<HTMLInputElement>('input[type="radio"]'),
		);
		const radioGroupNames = new Set(radioInputs.map((input) => input.name));
		expect(radioGroupNames.size).toBe(2);
	});
});
