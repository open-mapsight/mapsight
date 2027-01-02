import type {ReactNode} from "react";

import type {
	ValuesRequest as ApiValuesRequest,
	CountAggregatorClient,
	LastValuesRequest,
	RawValuesRequest,
	StationListResponse,
	StationTypeListResponse,
	TimeSeriesMapResponse,
} from "@mapsight/count-aggregator-api";
import type * as CountAggregatorApi from "@mapsight/count-aggregator-api";
import {QueryClient, QueryClientProvider} from "@tanstack/react-query";
import {renderHook, waitFor} from "@testing-library/react";
import {beforeEach, describe, expect, it, vi} from "vitest";

import {CountAggregatorProvider} from "../context/count-aggregator-provider.js";
import type {CountAggregatorConfig} from "../types/index.js";
import {
	useAggregatedValues,
	useAggregatedValuesQuery,
	useLastValues,
	useLastValuesQuery,
	usePresetsQuery,
	useRawValues,
	useRawValuesQuery,
	useStationTypeCounts,
	useStations,
	useTrafficEvents,
} from "./hooks.js";

const mocks = vi.hoisted(() => {
	const mockClient = {} as CountAggregatorClient;
	return {
		mockClient,
		createCountAggregatorClient: vi.fn(() => mockClient),
		listStationTypes: vi.fn(),
		listStations: vi.fn(),
		getLastValues: vi.fn(),
		getRawValues: vi.fn(),
		getValues: vi.fn(),
	};
});

vi.mock("@mapsight/count-aggregator-api", async (importActual) => {
	const actual = await importActual<typeof CountAggregatorApi>();

	return {
		...actual,
		createCountAggregatorClient: mocks.createCountAggregatorClient,
		listStationTypes: mocks.listStationTypes,
		listStations: mocks.listStations,
		getLastValues: mocks.getLastValues,
		getRawValues: mocks.getRawValues,
		getValues: mocks.getValues,
	};
});

const apiBaseUrl = "/mock/msp/public/count-aggregator";
const appId = "bicycleSensorTotal";

const config: CountAggregatorConfig = {
	apps: {
		[appId]: {
			id: appId,
			apiBaseUrl,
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

const stationListResponse: StationListResponse = {
	data: [
		{
			id: 150,
			type: "bicycleSensorTotal",
			origin_id: "138969",
			name: "Example Counter A",
			status: null,
			label: "Example Counter A",
			hasData: true,
			lastDataAt: "2026-06-10 22:00:00",
		},
	],
};

const valuesResponse: TimeSeriesMapResponse = {
	"150": {
		id: 150,
		fromDateTime: "2026-06-01 00:00:00",
		toDateTime: "2026-06-02 00:00:00",
		lastDateTime: "2026-06-02 00:00:00",
		resolution: "daily",
		stationId: "138969",
		values: [{datetime: "2026-06-01 00:00:00", value: 12}],
	},
};

const stationTypeListResponse: StationTypeListResponse = {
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
			type: "peopleCount",
			label: "People counters",
			station_count: 4,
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
	],
};

function createWrapper(): {
	queryClient: QueryClient;
	wrapper: ({children}: {children: ReactNode}) => ReactNode;
} {
	const queryClient = new QueryClient({
		defaultOptions: {
			queries: {retry: false},
		},
	});

	return {
		queryClient,
		wrapper({children}) {
			return (
				<QueryClientProvider client={queryClient}>
					<CountAggregatorProvider config={config}>
						{children}
					</CountAggregatorProvider>
				</QueryClientProvider>
			);
		},
	};
}

describe("count-aggregator hooks", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.listStations.mockResolvedValue(stationListResponse);
		mocks.listStationTypes.mockResolvedValue(stationTypeListResponse);
		mocks.getLastValues.mockResolvedValue(valuesResponse);
		mocks.getRawValues.mockResolvedValue({
			"150": {
				id: 150,
				stationId: "138969",
				values: [{datetime: "2026-06-01 12:34:56", value: 67.25}],
			},
		});
		mocks.getValues.mockResolvedValue(valuesResponse);
	});

	it("useStationTypeCounts maps station type summaries by type", async () => {
		const {queryClient, wrapper} = createWrapper();

		const {result} = renderHook(() => useStationTypeCounts(apiBaseUrl), {
			wrapper,
		});

		await waitFor(() =>
			expect(
				result.current.stationCountsByType?.get("bicycleSensorTotal"),
			).toBe(12),
		);

		expect(mocks.listStationTypes).toHaveBeenCalledWith(mocks.mockClient, {
			signal: expect.any(AbortSignal) as AbortSignal,
		});
		expect(
			queryClient.getQueryData([
				"count-aggregator",
				"station-types",
				apiBaseUrl,
			]),
		).toBe(stationTypeListResponse.data);
	});

	it("useStations loads stations with the typed helper and stores the expected query key", async () => {
		const {queryClient, wrapper} = createWrapper();

		const {result} = renderHook(() => useStations(appId), {wrapper});

		await waitFor(() => expect(result.current?.get(150)).toBeDefined());

		expect(mocks.createCountAggregatorClient).toHaveBeenCalledWith(
			apiBaseUrl,
		);
		expect(mocks.listStations).toHaveBeenCalledWith(
			mocks.mockClient,
			"bicycleSensorTotal",
			{signal: expect.any(AbortSignal) as AbortSignal},
		);
		expect(
			queryClient.getQueryData([
				"count-aggregator",
				appId,
				"stations",
				apiBaseUrl,
				"bicycleSensorTotal",
			]),
		).toBe(result.current);
	});

	it("useLastValues loads values with station ids, resolution, and optional params", async () => {
		const {queryClient, wrapper} = createWrapper();

		const request = {
			stationIds: [150],
			resolution: "hourly" as const,
			limit: 3,
			startDate: "2026-06-01",
		};
		const {result} = renderHook(() => useLastValues(appId, request), {
			wrapper,
		});

		await waitFor(() =>
			expect(result.current?.stationsById.get(150)).toBeDefined(),
		);

		expect(mocks.getLastValues).toHaveBeenCalledWith(
			mocks.mockClient,
			{
				type: "bicycleSensorTotal",
				...request,
				metrics: ["sum"],
			} satisfies LastValuesRequest,
			{signal: expect.any(AbortSignal) as AbortSignal},
		);
		expect(
			queryClient.getQueryData([
				"count-aggregator",
				appId,
				"last-values",
				apiBaseUrl,
				"bicycleSensorTotal",
				{...request, metrics: ["sum"]},
			]),
		).toBe(result.current);
	});

	it("useAggregatedValues respects enabled=false before fetching stepped results", async () => {
		const {wrapper} = createWrapper();
		const request = {
			stationIds: [150],
			startDate: new Date(2026, 5, 1),
			endDate: new Date(2026, 5, 2),
			resolution: "daily" as const,
		};

		const {result, rerender} = renderHook(
			({enabled}: {enabled: boolean}) =>
				useAggregatedValues(appId, request, {enabled}),
			{initialProps: {enabled: false}, wrapper},
		);

		expect(result.current).toBeUndefined();
		expect(mocks.getValues).not.toHaveBeenCalled();

		rerender({enabled: true});

		await waitFor(() =>
			expect(result.current?.stationsById.get(150)).toBeDefined(),
		);
		expect(mocks.getValues).toHaveBeenCalledWith(
			mocks.mockClient,
			{
				type: "bicycleSensorTotal",
				from: "2026-06-01",
				to: "2026-06-02",
				resolution: "daily",
				stationIds: [150],
				metrics: ["sum"],
			} satisfies ApiValuesRequest,
			{signal: expect.any(AbortSignal) as AbortSignal},
		);
	});

	it("useRawValues loads exact telemetry without a resolution", async () => {
		const {queryClient, wrapper} = createWrapper();
		const request = {
			stationIds: [150],
			from: "2026-06-01",
			to: "2026-06-02",
			limit: 50,
			order: "desc" as const,
		};

		const {result} = renderHook(() => useRawValues(appId, request), {
			wrapper,
		});

		await waitFor(() =>
			expect(
				result.current?.stationsById.get(150)?.values[0]?.value,
			).toBe(67.25),
		);

		expect(mocks.getRawValues).toHaveBeenCalledWith(
			mocks.mockClient,
			{
				type: "bicycleSensorTotal",
				...request,
			} satisfies RawValuesRequest,
			{signal: expect.any(AbortSignal) as AbortSignal},
		);
		expect(
			queryClient.getQueryData([
				"count-aggregator",
				appId,
				"raw-values",
				apiBaseUrl,
				"bicycleSensorTotal",
				{...request, metric: "sum"},
			]),
		).toBe(result.current);
	});

	it("aborts the station request when the last observer unmounts", async () => {
		mocks.listStations.mockReturnValue(new Promise(() => undefined));
		const {wrapper} = createWrapper();

		const {unmount} = renderHook(() => useStations(appId), {wrapper});

		await waitFor(() => expect(mocks.listStations).toHaveBeenCalled());
		const [, , options] = mocks.listStations.mock.calls[0] as [
			unknown,
			unknown,
			{signal: AbortSignal},
		];
		expect(options.signal.aborted).toBe(false);

		unmount();

		await waitFor(() => expect(options.signal.aborted).toBe(true));
	});

	it("passes the query signal to platform endpoint fetches", async () => {
		const fetchMock = vi.fn(() =>
			Promise.resolve(
				new Response(JSON.stringify([]), {
					status: 200,
					headers: {"Content-Type": "application/json"},
				}),
			),
		);
		vi.stubGlobal("fetch", fetchMock);
		const presetsAppId = "withPresets";
		const queryClient = new QueryClient({
			defaultOptions: {queries: {retry: false}},
		});
		const presetsConfig: CountAggregatorConfig = {
			...config,
			apps: {
				[presetsAppId]: {
					...config.apps[appId]!,
					id: presetsAppId,
					endpoints: {
						events: "/mock/events",
						presets: "/mock/presets",
					},
				},
			},
		};

		try {
			renderHook(
				() => {
					usePresetsQuery(presetsAppId);
					useTrafficEvents(
						presetsAppId,
						new Date(2026, 5, 1),
						new Date(2026, 5, 2),
					);
				},
				{
					wrapper: ({children}) => (
						<QueryClientProvider client={queryClient}>
							<CountAggregatorProvider config={presetsConfig}>
								{children}
							</CountAggregatorProvider>
						</QueryClientProvider>
					),
				},
			);

			await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
			expect(fetchMock).toHaveBeenCalledWith(
				"/mock/presets",
				expect.objectContaining({
					signal: expect.any(AbortSignal) as AbortSignal,
				}),
			);
			expect(fetchMock).toHaveBeenCalledWith(
				"/mock/events/2026-06-01/2026-06-02",
				expect.objectContaining({
					signal: expect.any(AbortSignal) as AbortSignal,
				}),
			);
		} finally {
			vi.unstubAllGlobals();
		}
	});

	it("exposes isPending and isError from query hooks for values, raw values, and last values", async () => {
		mocks.getValues.mockRejectedValueOnce(new Error("values failure"));
		mocks.getRawValues.mockRejectedValueOnce(new Error("raw failure"));
		mocks.getLastValues.mockRejectedValueOnce(
			new Error("last-values failure"),
		);
		const {wrapper} = createWrapper();

		const {result} = renderHook(
			() => ({
				aggregated: useAggregatedValuesQuery(appId, {
					stationIds: [150],
					startDate: new Date(2026, 5, 1),
					endDate: new Date(2026, 5, 2),
					resolution: "daily",
				}),
				raw: useRawValuesQuery(appId, {
					stationIds: [150],
					from: "2026-06-01",
					to: "2026-06-02",
				}),
				last: useLastValuesQuery(appId, {
					stationIds: [150],
					resolution: "daily",
					limit: 7,
				}),
			}),
			{wrapper},
		);

		expect(result.current.aggregated.isPending).toBe(true);
		expect(result.current.raw.isPending).toBe(true);
		expect(result.current.last.isPending).toBe(true);

		await waitFor(() => {
			expect(result.current.aggregated.isError).toBe(true);
			expect(result.current.raw.isError).toBe(true);
			expect(result.current.last.isError).toBe(true);
		});
	});

	it("guards null requests cleanly if refetch() is called manually on disabled value queries", async () => {
		const {wrapper} = createWrapper();

		const {result} = renderHook(
			() => ({
				aggregated: useAggregatedValuesQuery(appId, {stationIds: []}),
				raw: useRawValuesQuery(appId, {stationIds: []}),
				last: useLastValuesQuery(appId, {
					stationIds: [],
					resolution: "daily",
				}),
			}),
			{wrapper},
		);

		const [aggregatedResult, rawResult, lastResult] = await Promise.all([
			result.current.aggregated.refetch(),
			result.current.raw.refetch(),
			result.current.last.refetch(),
		]);

		expect(aggregatedResult.error).toBeInstanceOf(Error);
		expect(aggregatedResult.error?.message).toMatch(/Cannot fetch/);
		expect(rawResult.error).toBeInstanceOf(Error);
		expect(rawResult.error?.message).toMatch(/Cannot fetch/);
		expect(lastResult.error).toBeInstanceOf(Error);
		expect(lastResult.error?.message).toMatch(/Cannot fetch/);
		expect(mocks.getValues).not.toHaveBeenCalled();
		expect(mocks.getRawValues).not.toHaveBeenCalled();
		expect(mocks.getLastValues).not.toHaveBeenCalled();
	});
});
