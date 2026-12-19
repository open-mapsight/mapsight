import type {
	CountAggregatorClient,
	StationTypeListResponse,
} from "@mapsight/count-aggregator-api";
import type * as CountAggregatorApi from "@mapsight/count-aggregator-api";
import {beforeEach, describe, expect, it, vi} from "vitest";

import {
	getStationTypeDisplay,
	resetStationTypeDisplayCache,
} from "./station-type-display-cache.js";

const mocks = vi.hoisted(() => {
	const mockClient = {} as CountAggregatorClient;
	return {
		mockClient,
		createCountAggregatorClient: vi.fn(() => mockClient),
		listStationTypes: vi.fn(),
	};
});

vi.mock("@mapsight/count-aggregator-api", async (importActual) => {
	const actual = await importActual<typeof CountAggregatorApi>();

	return {
		...actual,
		createCountAggregatorClient: mocks.createCountAggregatorClient,
		listStationTypes: mocks.listStationTypes,
	};
});

const apiBaseUrl = "https://example.test/msp/public/count-aggregator";

const stationTypesResponse: StationTypeListResponse = {
	data: [
		{
			type: "bicycleSensorTotal",
			label: "Bicycle counters",
			station_count: 12,
			category: {id: "traffic", label: "Traffic"},
			defaultMetric: "sum",
			supportedResolutions: ["daily", "hourly"],
			metrics: [
				{
					id: "sum",
					label: "Sum",
					unit: null,
					displayPrecision: 0,
					defaultMetric: "sum",
					aggregation: ["sum"],
				},
			],
		},
		{
			type: "weatherTemp",
			label: "Temperature",
			station_count: 3,
			category: {id: "weather", label: "Weather"},
			defaultMetric: "mean",
			supportedResolutions: ["hourly", "daily"],
			metrics: [
				{
					id: "mean",
					label: "Mean",
					unit: "°C",
					displayPrecision: 1,
					defaultMetric: "mean",
					aggregation: ["mean"],
				},
			],
		},
	],
};

describe("station-type-display-cache", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		resetStationTypeDisplayCache();
	});

	it("evicts a rejected promise so a subsequent retry succeeds", async () => {
		mocks.listStationTypes
			.mockRejectedValueOnce(new Error("Transient network failure"))
			.mockResolvedValueOnce(stationTypesResponse);

		await expect(
			getStationTypeDisplay(apiBaseUrl, "weatherTemp"),
		).rejects.toThrow("Transient network failure");

		const display = await getStationTypeDisplay(apiBaseUrl, "weatherTemp");

		expect(display).toBeDefined();
		expect(display?.valueUnit).toBe("°C");
		expect(mocks.listStationTypes).toHaveBeenCalledTimes(2);
	});

	it("shares a single in-flight request across concurrent callers", async () => {
		let resolveRequest!: (value: StationTypeListResponse) => void;
		mocks.listStationTypes.mockReturnValue(
			new Promise<StationTypeListResponse>((resolve) => {
				resolveRequest = resolve;
			}),
		);

		const firstCall = getStationTypeDisplay(
			apiBaseUrl,
			"bicycleSensorTotal",
		);
		const secondCall = getStationTypeDisplay(apiBaseUrl, "weatherTemp");

		expect(mocks.listStationTypes).toHaveBeenCalledTimes(1);

		resolveRequest(stationTypesResponse);

		const [firstDisplay, secondDisplay] = await Promise.all([
			firstCall,
			secondCall,
		]);

		expect(firstDisplay?.primaryMetricLabel).toBe("Sum");
		expect(secondDisplay?.valueUnit).toBe("°C");
		expect(mocks.listStationTypes).toHaveBeenCalledTimes(1);
	});

	it("does not evict a newer cache entry when an earlier in-flight request rejects", async () => {
		let rejectFirst!: (reason?: unknown) => void;
		mocks.listStationTypes
			.mockReturnValueOnce(
				new Promise<StationTypeListResponse>((_resolve, reject) => {
					rejectFirst = reject;
				}),
			)
			.mockResolvedValueOnce(stationTypesResponse);

		const staleCall = getStationTypeDisplay(apiBaseUrl, "weatherTemp");

		// Simulate cache reset and a fresh successful load before the stale call rejects.
		resetStationTypeDisplayCache();
		const freshDisplay = await getStationTypeDisplay(
			apiBaseUrl,
			"weatherTemp",
		);
		expect(freshDisplay?.valueUnit).toBe("°C");

		rejectFirst(new Error("Stale failure"));
		await expect(staleCall).rejects.toThrow("Stale failure");

		// The fresh cached entry must still be present (no third network call).
		const cachedDisplay = await getStationTypeDisplay(
			apiBaseUrl,
			"bicycleSensorTotal",
		);
		expect(cachedDisplay?.primaryMetricLabel).toBe("Sum");
		expect(mocks.listStationTypes).toHaveBeenCalledTimes(2);
	});
});
