import {useEffect, useRef, useState} from "react";

import {
	COUNT_AGGREGATOR_DATA_VIEW_REQUEST_EVENT,
	type CountAggregatorDataViewRequestDetail,
	CountAggregatorWizard,
} from "@mapsight/count-aggregator-ui";
import App from "@mapsight/ui/components/app";
import Instance from "@mapsight/ui/components/instance";

import {bsView, pt} from "../../shared/geo.ts";
import {CityShell} from "./city-shell.tsx";
import {metric, stationMap, useStationOptions} from "./station-map.ts";

function counter(
	id: number,
	name: string,
	lon: number,
	lat: number,
	type: "bicycleSensorTotal" | "peopleCount",
) {
	const bike = type === "bicycleSensorTotal";
	const icon = bike ? "bike/#0369a1" : "fa-person-walking/#7c3aed";
	const label = bike ? "Daily cyclists" : "Daily pedestrians";
	return pt(String(id), lon, lat, {
		name,
		mapsightIconId: icon,
		description: metric(type, id, label, icon),
	});
}

const {mapProps, firstId} = stationMap(
	[
		counter(
			1,
			"P+R Nord — Radweg West",
			10.526,
			52.285,
			"bicycleSensorTotal",
		),
		counter(
			2,
			"P+R Nord — Ringweg Ost",
			10.533,
			52.283,
			"bicycleSensorTotal",
		),
		counter(3, "Ringgleis West", 10.503, 52.266, "bicycleSensorTotal"),
		counter(201, "Bohlweg Promenade", 10.5284, 52.2646, "peopleCount"),
		counter(202, "Schlossplatz Arcade", 10.532, 52.261, "peopleCount"),
	],
	bsView(13, 10, 18, [10.519, 52.273]),
);

const compareOptions = {
	getDataViewHref: () => "#counter-comparison",
	dataViewLabel: "Compare counters →",
};

export default function CounterDrawer() {
	const options = useStationOptions(firstId, compareOptions);
	const host = useRef<HTMLDivElement>(null);
	const drawer = useRef<HTMLDialogElement>(null);
	const [request, setRequest] =
		useState<CountAggregatorDataViewRequestDetail>();

	useEffect(() => {
		const element = host.current!;
		function compare(event: Event) {
			event.preventDefault();
			drawer.current?.showModal();
			setRequest(
				(event as CustomEvent<CountAggregatorDataViewRequestDetail>)
					.detail,
			);
		}
		element.addEventListener(
			COUNT_AGGREGATOR_DATA_VIEW_REQUEST_EVENT,
			compare,
		);
		return () =>
			element.removeEventListener(
				COUNT_AGGREGATOR_DATA_VIEW_REQUEST_EVENT,
				compare,
			);
	}, []);

	return (
		<div ref={host}>
			<Instance {...mapProps} createOptions={options}>
				<App />
			</Instance>
			<dialog
				ref={drawer}
				id="counter-comparison"
				aria-label="Compare counters"
				onClose={() => setRequest(undefined)}
				className="fixed inset-y-0 right-0 m-0 ml-auto h-dvh max-h-full w-full max-w-2xl overflow-auto bg-white p-0 shadow-xl backdrop:bg-slate-950/30"
			>
				<header className="sticky top-0 z-10 flex items-center justify-between bg-sky-950 px-4 py-3 text-white">
					<h2 className="font-bold">
						{request?.stationType === "peopleCount"
							? "Pedestrian"
							: "Bicycle"}{" "}
						counters
					</h2>
					<button
						type="button"
						className="rounded border px-3 py-1"
						onClick={() => drawer.current?.close()}
					>
						Close
					</button>
				</header>
				{request && (
					<CityShell
						className="p-4"
						configure={({apps}) => {
							const app = apps[request.stationType];
							if (app) app.uiVariant = "stepped";
						}}
					>
						<CountAggregatorWizard
							appId={request.stationType}
							initialSelectedStationIds={request.stationIds}
						/>
					</CityShell>
				)}
			</dialog>
		</div>
	);
}
