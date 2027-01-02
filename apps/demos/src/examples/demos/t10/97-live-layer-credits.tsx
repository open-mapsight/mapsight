import Instance from "@mapsight/ui/components/instance";
import MapsightMap from "@mapsight/ui/components/map";
import {features, map} from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {interactiveFeatures, metaData} from "@mapsight/ui/config/map/layers";
import useLayerVisibility from "@mapsight/ui/hooks/useLayerVisibility";
import useVisibleLayerAttributions from "@mapsight/ui/hooks/useVisibleLayerAttributions";

import {baseOsmLayer, bsView, fc, pt} from "../../shared/geo.ts";
import {examplesStyle} from "../../shared/styles.ts";
import {embedOptions} from "./embed-options.ts";

const config = {
	...map(
		{
			osm: baseOsmLayer(),
			murals: interactiveFeatures(
				"murals",
				true,
				metaData("Murals", "Murals · Paint the City collective"),
			),
			studios: interactiveFeatures(
				"studios",
				true,
				metaData("Studios", "Studios · Open Doors directory"),
			),
		},
		bsView(15, 11, 18, [10.525, 52.265]),
	),
	...features({
		murals: plain(
			fc([
				pt("m1", 10.521, 52.266, {
					mapsightIconId: "M1/#be123c",
					markerCaption: "Night owl",
				}),
				pt("m2", 10.529, 52.263, {
					mapsightIconId: "M2/#be123c",
					markerCaption: "Wild rye",
				}),
			]),
		),
		studios: plain(
			fc([
				pt("s1", 10.522, 52.263, {
					mapsightIconId: "S1/#0f766e",
					markerCaption: "Ink lab",
				}),
				pt("s2", 10.528, 52.267, {
					mapsightIconId: "S2/#0f766e",
					markerCaption: "Kiln",
				}),
			]),
		),
	}),
};

function Toggle({id, color}: {id: string; color: string}) {
	const [visible, setVisible] = useLayerVisibility(id);
	return (
		<label
			className="flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm font-semibold capitalize"
			style={{color}}
		>
			<input
				type="checkbox"
				checked={visible}
				onChange={() => setVisible(!visible)}
				style={{accentColor: color}}
			/>
			{id}
		</label>
	);
}

function Byline() {
	const credits = useVisibleLayerAttributions();
	return (
		<footer
			className="flex flex-wrap items-center gap-x-5 gap-y-1 bg-slate-900 p-4 text-xs text-white"
			aria-live="polite"
		>
			<strong className="text-amber-300 uppercase">Sources</strong>
			<a href="https://www.openstreetmap.org/copyright">
				© OpenStreetMap contributors
			</a>
			{Object.entries(credits).map(
				([id, credit]) =>
					id !== "osm" && <span key={id}>{credit}</span>,
			)}
		</footer>
	);
}

export default function LiveLayerCreditsDemo() {
	return (
		<Instance
			styleFunction={examplesStyle}
			baseMapsightConfig={config}
			createOptions={embedOptions}
		>
			<div className="flex h-full min-h-[480px] flex-col bg-white text-slate-900">
				<header className="flex flex-wrap items-center gap-3 p-4">
					<h2 className="mr-auto font-serif text-3xl max-sm:w-full">
						Art in the streets
					</h2>
					<Toggle id="murals" color="#be123c" />
					<Toggle id="studios" color="#0f766e" />
				</header>
				<div className="min-h-80 flex-1">
					<MapsightMap mapTitle="Murals and open studios" />
				</div>
				<Byline />
			</div>
		</Instance>
	);
}
