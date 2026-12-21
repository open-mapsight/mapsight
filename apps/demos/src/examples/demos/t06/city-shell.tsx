import "@mapsight/count-aggregator-ui/styles.css";

import {useMemo} from "react";

import {
	createCountAggregatorClient,
	listStationTypes,
} from "@mapsight/count-aggregator-api";
import {
	type CountAggregatorConfig,
	type CountAggregatorLocale,
	CountAggregatorShell,
	type CountAggregatorShellProps,
	createStationTypeAppsConfig,
} from "@mapsight/count-aggregator-ui";
import {QueryClient, useQuery} from "@tanstack/react-query";

import {SMART_CITY_API} from "../../shared/smart-city-mock.ts";

const client = createCountAggregatorClient(SMART_CITY_API);
const queryClient = new QueryClient();

type Props = Omit<CountAggregatorShellProps, "config" | "queryClient"> & {
	locale?: CountAggregatorLocale;
	configure?: (config: CountAggregatorConfig) => void;
};

/** Discover the available resolutions, units and metrics before mounting a chart or wizard. */
export function CityShell({locale = "en", configure, ...props}: Props) {
	const {data, isError} = useQuery(
		{
			queryKey: ["station-types", SMART_CITY_API],
			queryFn: ({signal}) => listStationTypes(client, {signal}),
			staleTime: 300_000,
			retry: 1,
		},
		queryClient,
	);

	const config = useMemo(() => {
		if (!data) return;
		const next = createStationTypeAppsConfig(data.data, {
			apiBaseUrl: SMART_CITY_API,
			locale,
		});
		next.sectionHeadingAs = "h3";
		configure?.(next);
		return next;
	}, [data, configure, locale]);

	if (isError) return <p role="alert">Could not load station types.</p>;
	if (!config) return <p role="status">Loading stations…</p>;
	return (
		<CountAggregatorShell
			config={config}
			queryClient={queryClient}
			{...props}
		/>
	);
}
