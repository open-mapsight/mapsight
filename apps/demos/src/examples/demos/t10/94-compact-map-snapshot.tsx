import {useState} from "react";
import {useSelector} from "react-redux";

import Instance from "@mapsight/ui/components/instance";
import MapFrame from "@mapsight/ui/components/map-frame";
import {features, map} from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {interactiveFeatures} from "@mapsight/ui/config/map/layers";
import {compactFeatureSourceIndexes} from "@mapsight/ui/embed/compact-feature-source-indexes";
import type {
	CreateOptions,
	MapsightUiReHydrationState,
} from "@mapsight/ui/types";

import type {FeatureSourcesState} from "@mapsight/core/lib/feature-sources/types";
import type {State} from "@mapsight/core/types";

import {baseOsmLayer, bsView, fc, pt} from "../../shared/geo.ts";
import {examplesStyle} from "../../shared/styles.ts";
import {embedOptions} from "./embed-options.ts";

const markets = fc([
	pt("flowers", 10.5202, 52.266, {
		markerCaption: "Flowers",
		mapsightIconId: "F/#be123c",
	}),
	pt("bread", 10.524, 52.2638, {
		markerCaption: "Bakery",
		mapsightIconId: "B/#92400e",
	}),
	pt("orchard", 10.529, 52.265, {
		markerCaption: "Apples",
		mapsightIconId: "A/#047857",
	}),
]);
const base = {
	...map(
		{osm: baseOsmLayer(), markets: interactiveFeatures("markets", true)},
		bsView(15, 11, 18, [10.5246, 52.265]),
	),
	...features({markets: plain()}),
};
const options: CreateOptions = {
	...embedOptions,
	reHydratedState: {app: {}, featureSources: {markets: plain(markets)}},
};

function Payload({
	restore,
}: {
	restore: (snapshot: MapsightUiReHydrationState) => void;
}) {
	const featureSources = useSelector(
		(state: State) => state.featureSources as FeatureSourcesState,
	);
	const full = {app: {}, featureSources};
	const snapshot = compactFeatureSourceIndexes(full);
	const compact = JSON.stringify(snapshot);
	const source = featureSources.markets;
	const fullBytes = new Blob([JSON.stringify(full)]).size;
	const compactBytes = new Blob([compact]).size;
	return (
		<div className="flex min-w-0 flex-col justify-center gap-4 bg-slate-950 p-5 text-slate-100 md:p-8">
			<h2 className="text-xl font-semibold">Market directory</h2>
			<p className="text-sm text-slate-300">
				Drop the lookup tables from the saved copy. Restore it in a
				fresh map to rebuild them.
			</p>
			<div className="font-mono text-2xl">
				{fullBytes} B →{" "}
				<strong className="text-emerald-300">{compactBytes} B</strong>
			</div>
			<pre className="max-h-40 overflow-y-auto rounded-lg bg-slate-800 p-3 font-mono text-sm break-all whitespace-pre-wrap md:max-h-[340px]">
				{JSON.stringify(snapshot, null, 2)}
			</pre>
			<button
				className="rounded-lg bg-emerald-300 px-3 py-2 text-sm font-bold text-slate-950"
				type="button"
				onClick={() =>
					restore(JSON.parse(compact) as MapsightUiReHydrationState)
				}
			>
				Restore compact snapshot
			</button>
			<p className="text-xs">
				Live store · {source?.ids?.length ?? 0} IDs ·{" "}
				{Object.keys(source?.featuresById ?? {}).length} indexed
				features
			</p>
		</div>
	);
}

export default function CompactMapSnapshotDemo() {
	const [boot, setBoot] = useState({count: 0, options});
	return (
		<div className="grid min-h-full grid-cols-[repeat(auto-fit,minmax(min(100%,310px),1fr))]">
			<Instance
				key={boot.count}
				styleFunction={examplesStyle}
				baseMapsightConfig={base}
				createOptions={boot.options}
			>
				<MapFrame className="min-h-80" mapTitle="Market directory">
					<span
						className="absolute top-3 left-3 rounded bg-white px-3 py-1 text-xs font-medium text-slate-900"
						role="status"
					>
						{boot.count
							? `Restored snapshot · run ${boot.count}`
							: "Original store"}
					</span>
				</MapFrame>
				<Payload
					restore={(reHydratedState) =>
						setBoot({
							count: boot.count + 1,
							options: {...options, reHydratedState},
						})
					}
				/>
			</Instance>
		</div>
	);
}
