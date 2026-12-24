import type {
	CountAggregatorClient,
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
import type {CountAggregatorConfig, Station} from "../../types/index.js";
import {
	type OverviewChartConfig,
	OverviewChartPanel,
} from "./overview-chart-panel.js";
import type * as TimeSeriesChartModule from "./time-series-chart.js";

const mocks = vi.hoisted(() => {
	const mockClient = {} as CountAggregatorClient;
	return {
		mockClient,
		createCountAggregatorClient: vi.fn(() => mockClient),
		getLastValues: vi.fn(),
	};
});

vi.mock("@mapsight/count-aggregator-api", async (importActual) => {
	const actual = await importActual<typeof CountAggregatorApi>();

	return {
		...actual,
		createCountAggregatorClient: mocks.createCountAggregatorClient,
		getLastValues: mocks.getLastValues,
	};
});

vi.mock("./time-series-chart.js", async (importActual) => {
	const actual = await importActual<typeof TimeSeriesChartModule>();

	return {
		...actual,
		TimeSeriesChart({type, endDate}: {type: string; endDate: Date}) {
			return (
				<div
					data-testid="time-series-chart"
					data-chart-type={type}
					data-end={endDate.toISOString()}
				/>
			);
		},
	};
});

const appId = "bicycleSensorTotal";

const config: CountAggregatorConfig = {
	locale: "en",
	apps: {
		[appId]: {
			id: appId,
			apiBaseUrl: "/mock/msp/public/count-aggregator",
			stationType: "bicycleSensorTotal",
			defaultMetric: "sum",
			defaultResolution: "daily",
		},
	},
	links: {
		calendarUrl: (dateYmd) => `/calendar/${dateYmd}`,
		eventUrl: (dateYmd, eventId) => `/calendar/${dateYmd}/${eventId}`,
	},
};

const stationsById = new Map<number, Station>([
	[
		150,
		{
			id: 150,
			typeName: "bicycleSensorTotal",
			status: null,
			label: "Example Counter A",
			originId: "138969",
		},
	],
]);

const charts: readonly OverviewChartConfig[] = [
	{
		title: "Last 7 days",
		resolution: "daily",
		limit: 7,
		chartType: "area",
	},
];

const lastValuesResponse: TimeSeriesMapResponse = {
	"150": {
		id: 150,
		fromDateTime: "2026-06-01 00:00:00",
		toDateTime: "2026-06-07 00:00:00",
		lastDateTime: "2026-06-07 00:00:00",
		resolution: "daily",
		stationId: "138969",
		values: [{datetime: "2026-06-01 00:00:00", value: 18}],
	},
};

function renderOverview(
	queryClient: QueryClient,
	configOverride: Partial<CountAggregatorConfig> = {},
) {
	return render(
		<QueryClientProvider client={queryClient}>
			<CountAggregatorProvider config={{...config, ...configOverride}}>
				<OverviewChartPanel
					appId={appId}
					stationIds={[150]}
					charts={charts}
					stationsById={stationsById}
				/>
			</CountAggregatorProvider>
		</QueryClientProvider>,
	);
}

describe("OverviewChartPanel", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	afterEach(() => {
		cleanup();
	});

	it("renders an accessible loading status while fetching and replaces it with an alert on failure without cached data", async () => {
		let rejectRequest!: (reason?: unknown) => void;
		mocks.getLastValues.mockReturnValueOnce(
			new Promise<TimeSeriesMapResponse>((_resolve, reject) => {
				rejectRequest = reject;
			}),
		);

		const queryClient = new QueryClient({
			defaultOptions: {queries: {retry: false}},
		});
		renderOverview(queryClient);

		expect(screen.getByRole("status").textContent).toContain(
			"Loading measurements",
		);
		expect(screen.queryByTestId("time-series-chart")).toBeNull();

		rejectRequest(new Error("initial overview failure"));

		await waitFor(() =>
			expect(screen.getByRole("alert").textContent).toContain(
				"Measurements could not be loaded",
			),
		);
		expect(screen.queryByTestId("time-series-chart")).toBeNull();
	});

	it("preserves the rendered chart alongside a warning banner when a background refresh fails", async () => {
		mocks.getLastValues
			.mockResolvedValueOnce(lastValuesResponse)
			.mockRejectedValueOnce(new Error("overview refresh failure"));

		const queryClient = new QueryClient({
			defaultOptions: {queries: {retry: false}},
		});
		renderOverview(queryClient);

		await waitFor(() =>
			expect(screen.getByTestId("time-series-chart")).toBeTruthy(),
		);

		await queryClient.refetchQueries({
			queryKey: ["count-aggregator", appId, "last-values"],
		});

		await waitFor(() =>
			expect(screen.getByRole("alert").textContent).toContain(
				"Measurements could not be loaded",
			),
		);
		expect(screen.getByTestId("time-series-chart")).toBeTruthy();
	});

	it("shows a summary before and a table after each chart", async () => {
		mocks.getLastValues.mockResolvedValueOnce(lastValuesResponse);
		renderOverview(new QueryClient());

		const chart = await screen.findByTestId("time-series-chart");
		const summary = screen.getByText(/^Example Counter A: one value, 18 /);
		const button = screen.getByRole("button", {name: "Show as table"});
		expect(summary.compareDocumentPosition(chart)).toBe(
			Node.DOCUMENT_POSITION_FOLLOWING,
		);
		expect(chart.compareDocumentPosition(button)).toBe(
			Node.DOCUMENT_POSITION_FOLLOWING,
		);

		fireEvent.click(button);
		expect(
			screen.getAllByRole("cell").map(({textContent}) => textContent),
		).toEqual(["18"]);
	});

	it("names the whole period in the table of a shortened chart", async () => {
		const start = Date.UTC(2026, 0, 1);
		mocks.getLastValues.mockResolvedValueOnce({
			"150": {
				...lastValuesResponse["150"]!,
				resolution: "hourly",
				values: Array.from({length: 8760}, (_, hour) => ({
					datetime: new Date(start + hour * 3_600_000)
						.toISOString()
						.slice(0, 19)
						.replace("T", " "),
					value: hour,
				})),
			},
		});
		renderOverview(new QueryClient());

		const chart = await screen.findByTestId("time-series-chart");
		expect(chart.dataset.end).toBe("2026-07-28T07:00:00.000Z");
		fireEvent.click(screen.getByRole("button", {name: "Show as table"}));
		expect(
			screen.getByRole("table", {
				name: "Measurements: Example Counter A; Sum; January 1, 2026 to December 31, 2026",
			}),
		).toBeTruthy();
	});

	it("leaves out the summary and the table when their features are off", async () => {
		mocks.getLastValues.mockResolvedValueOnce(lastValuesResponse);
		renderOverview(new QueryClient(), {
			apps: {
				[appId]: {
					...config.apps[appId]!,
					features: {chartSummary: false, chartTable: false},
				},
			},
		});

		await screen.findByTestId("time-series-chart");
		expect(screen.queryByText(/^Example Counter A:/)).toBeNull();
		expect(
			screen.queryByRole("button", {name: "Show as table"}),
		).toBeNull();
	});
});
