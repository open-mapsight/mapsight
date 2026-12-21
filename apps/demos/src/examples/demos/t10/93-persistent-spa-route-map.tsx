import {useEffect, useSyncExternalStore} from "react";
import {useSelector} from "react-redux";

import Instance from "@mapsight/ui/components/instance";
import MapsightMap from "@mapsight/ui/components/map";
import {features, map} from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {interactiveFeatures} from "@mapsight/ui/config/map/layers";
import useFeatureSelection from "@mapsight/ui/hooks/useFeatureSelection";
import useFeatureSourceActions from "@mapsight/ui/hooks/useFeatureSourceActions";
import useMapActions from "@mapsight/ui/hooks/useMapActions";
import {selectedFeatureSelector} from "@mapsight/ui/store/selectors";

import {baseOsmLayer, bsView, fc, lonLatTo3857, pt} from "../../shared/geo.ts";
import {examplesStyle} from "../../shared/styles.ts";
import {embedOptions} from "./embed-options.ts";

const routes = [
	{
		hash: "#rail",
		name: "Arrive by rail",
		center: [10.539, 52.253],
		stops: ["Station", "Bike hire"],
		color: "#0369a1",
	},
	{
		hash: "#art",
		name: "See the collection",
		center: [10.529, 52.2645],
		stops: ["Museum", "Print room"],
		color: "#9333ea",
	},
	{
		hash: "#parks",
		name: "Walk the gardens",
		center: [10.521, 52.27],
		stops: ["Pavilion", "Glasshouse"],
		color: "#0f766e",
	},
] as const;
const config = {
	...map(
		{osm: baseOsmLayer(), stops: interactiveFeatures("stops", true)},
		bsView(15, 11, 18, routes[0].center),
	),
	...features({stops: plain({type: "FeatureCollection", features: []})}),
};

function subscribe(notify: () => void) {
	window.addEventListener("hashchange", notify);
	return () => window.removeEventListener("hashchange", notify);
}

function Itinerary() {
	const {animate} = useMapActions();
	const {clear} = useFeatureSelection();
	const {setData} = useFeatureSourceActions("stops");
	const selected = useSelector(selectedFeatureSelector);
	const hash = useSyncExternalStore(subscribe, () => window.location.hash);
	const route = routes.find((entry) => entry.hash === hash) ?? routes[0];
	useEffect(() => {
		const [lon, lat] = route.center;
		const stops = route.stops.map((name, i) =>
			pt(
				route.hash + i,
				lon + (i ? 0.003 : -0.003),
				lat + (i ? -0.001 : 0.001),
				{
					name,
					markerCaption: name,
					mapsightIconId: `${i + 1}/${route.color}`,
				},
			),
		);
		clear();
		setData(fc(stops));
		animate({
			center: lonLatTo3857(lon, lat),
			zoom: 15,
			duration: 450,
		});
	}, [animate, clear, setData, route]);
	return (
		<div className="flex h-full min-h-[480px] flex-col bg-slate-950 text-white">
			<nav aria-label="Itinerary" className="flex flex-wrap gap-2 p-4">
				{routes.map((item, index) => (
					<a
						key={item.hash}
						href={item.hash}
						aria-current={item === route ? "page" : undefined}
						className="rounded-lg px-4 py-2 text-sm font-semibold hover:bg-slate-800 aria-[current=page]:bg-white aria-[current=page]:text-slate-950"
					>
						0{index + 1} · {item.name}
					</a>
				))}
			</nav>
			<div className="min-h-80 flex-1">
				<MapsightMap mapTitle={route.name} />
			</div>
			<footer className="flex flex-wrap justify-between gap-3 p-4 text-xs">
				<span aria-live="polite">
					<code className="mr-3 text-sky-300">{route.hash}</code>
					{selected
						? String(selected.properties.name)
						: route.stops.join("  →  ")}
				</span>
				<a href="https://www.openstreetmap.org/copyright">
					© OpenStreetMap contributors
				</a>
			</footer>
		</div>
	);
}

export default function PersistentSpaRouteMapDemo() {
	return (
		<Instance
			styleFunction={examplesStyle}
			baseMapsightConfig={config}
			createOptions={embedOptions}
		>
			<Itinerary />
		</Instance>
	);
}
