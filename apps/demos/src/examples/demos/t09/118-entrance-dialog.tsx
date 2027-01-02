import {useState} from "react";
import {useSelector} from "react-redux";

import Instance from "@mapsight/ui/components/instance";
import MapFrame from "@mapsight/ui/components/map-frame";
import NativeDialog from "@mapsight/ui/components/native-dialog";
import {features, map} from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {interactiveFeatures} from "@mapsight/ui/config/map/layers";
import useFeatureSelection from "@mapsight/ui/hooks/useFeatureSelection";
import {selectedFeatureSelector} from "@mapsight/ui/store/selectors";

import {baseOsmLayer, bsView, fc, pt} from "../../shared/geo.ts";
import {examplesStyle} from "../../shared/styles.ts";
import {embedOptions} from "../t10/embed-options.ts";

const gates = fc([
	pt("W", 10.5249, 52.269, {
		name: "West gate",
		description: "Level path from the tram stop",
		mapsightIconId: "W/#0f766e",
	}),
	pt("N", 10.5268, 52.27, {
		name: "North gate",
		description: "Six steps to the ticket office",
		mapsightIconId: "N/#0f766e",
	}),
	pt("E", 10.5286, 52.2685, {
		name: "East gate",
		description: "Ramp beside the taxi stand",
		mapsightIconId: "E/#0f766e",
	}),
]);
const config = {
	...map(
		{osm: baseOsmLayer(), gates: interactiveFeatures("gates", true)},
		bsView(16),
	),
	...features({gates: plain(gates)}),
};

function GatePicker() {
	const {select} = useFeatureSelection();
	const gate = useSelector(selectedFeatureSelector);
	const [open, setOpen] = useState(false);
	return (
		<header className="flex flex-wrap items-center justify-between gap-3 bg-teal-950 p-4 text-white">
			<div role="status">
				<strong>
					{gate?.properties.name ?? "Concert hall entrances"}
				</strong>
				<p>
					{gate?.properties.description ??
						"Pick a gate to see the approach."}
				</p>
			</div>
			<button
				type="button"
				aria-haspopup="dialog"
				className="rounded-lg bg-teal-100 px-4 py-2 font-semibold text-teal-950"
				onClick={() => setOpen(true)}
			>
				Choose entrance
			</button>
			<NativeDialog
				isOpen={open}
				onClose={() => setOpen(false)}
				title="Choose an entrance"
				hideCloseButton
				className="m-auto w-96 rounded-xl text-slate-950 backdrop:bg-slate-950/60"
				sheetClassName="grid gap-3 p-5 [&_h2]:text-xl [&_h2]:font-bold"
			>
				{gates.features.map(({id, properties}) => (
					<button
						key={id}
						type="button"
						className="rounded-lg border border-teal-200 p-3 text-left hover:bg-teal-50"
						onClick={() => {
							select(id);
							setOpen(false);
						}}
					>
						<strong className="block text-teal-900">
							{String(properties.name)}
						</strong>
						{String(properties.description)}
					</button>
				))}
				<button
					type="button"
					className="py-2 underline"
					onClick={() => setOpen(false)}
				>
					Cancel
				</button>
			</NativeDialog>
		</header>
	);
}

export default function EntranceDialog() {
	return (
		<Instance
			baseMapsightConfig={config}
			createOptions={embedOptions}
			styleFunction={examplesStyle}
		>
			<div className="flex h-full flex-col">
				<GatePicker />
				<MapFrame
					className="min-h-72 flex-1"
					mapTitle="Concert hall gates"
				/>
			</div>
		</Instance>
	);
}
