import {useEffect, useRef} from "react";
import {useSelector, useStore} from "react-redux";

import {featureSourceToView} from "@mapsight/ui/async-status";
import {AsyncStatusRegion} from "@mapsight/ui/async-status/components";
import Instance from "@mapsight/ui/components/instance";
import {features, map} from "@mapsight/ui/config";
import {FEATURE_SOURCES} from "@mapsight/ui/config/constants/controllers";
import {xhrJsonRefreshing} from "@mapsight/ui/config/feature/sources";
import {interactiveFeatures} from "@mapsight/ui/config/map/layers";
import createDefaultPlugins from "@mapsight/ui/plugins/browser-defaults";

import {
	load,
	pauseRefreshUntilNextLoad,
} from "@mapsight/core/lib/feature-sources/actions";
import {createMemoryFeatureSourceCache} from "@mapsight/core/lib/feature-sources/cache";
import type {FeatureSourcesState} from "@mapsight/core/lib/feature-sources/types";
import type {EnhancedStore} from "@mapsight/core/types";

import {baseOsmLayer, bsView, fc, pt} from "../../shared/geo.ts";
import {examplesStyle} from "../../shared/styles.ts";
import {MapPanel, initialFit} from "./map-panel.tsx";
import {delay, fixtureUrl, useMockFeeds} from "./mock-feeds.ts";

const url = fixtureUrl("bike-docks");
const docks = [
	{name: "Schloss", lon: 10.527, lat: 52.264, spaces: 12},
	{name: "Campus", lon: 10.531, lat: 52.274, spaces: 8},
	{name: "Magni", lon: 10.535, lat: 52.267, spaces: 5},
	{name: "Eiermarkt", lon: 10.519, lat: 52.268, spaces: 9},
];

function snapshot(poll: number) {
	// Alternate between new readings and collection-only metadata changes.
	const tick = Math.ceil(poll / 2);
	const points = docks.map(({name, lon, lat, spaces}, i) => {
		const free = spaces + Math.round(4 * Math.sin(tick + i));
		return pt(name, lon, lat, {
			name,
			free,
			mapsightIconId: `${free}/${free < 5 ? "#b45309" : "#047857"}`,
			markerCaption: name,
		});
	});
	return {...fc(points), poll};
}

const config = {
	...map(
		{
			osm: baseOsmLayer(),
			docks: interactiveFeatures(
				"docks",
				true,
				{},
				"features",
				initialFit(15),
			),
		},
		bsView(15),
	),
	...features({docks: xhrJsonRefreshing(url, 2500)}),
};
const options = {
	lang: "en",
	plugins: createDefaultPlugins(),
	// Respect the feed's no-store header on every scheduled request.
	featureSourceCache: createMemoryFeatureSourceCache(),
	uiState: {map: {show: true}},
};

function DockBoard() {
	const store = useStore() as EnhancedStore;
	const source = useSelector(
		(s: {featureSources: FeatureSourcesState}) => s.featureSources.docks,
	);
	const poll = useRef(0);
	useMockFeeds({
		[url]: async () => {
			await delay(120);
			return Response.json(snapshot(++poll.current), {
				headers: {"Cache-Control": "no-store"},
			});
		},
	});

	const pause = () =>
		store.dispatch(pauseRefreshUntilNextLoad(FEATURE_SOURCES, "docks"));
	const refresh = () =>
		void store.dispatch(
			load(FEATURE_SOURCES, "docks", {forceRefresh: true}),
		);
	useEffect(
		() => () => {
			store.dispatch(pauseRefreshUntilNextLoad(FEATURE_SOURCES, "docks"));
		},
		[store],
	);

	const view = featureSourceToView(source, {refetch: refresh});
	const data = source?.data as ReturnType<typeof snapshot> | null;
	return (
		<MapPanel>
			<strong>Free bike spaces</strong>
			<AsyncStatusRegion
				view={view}
				pausedMessage="Frozen"
				loadingMessage="Loading docks…"
			>
				<div className="flex flex-wrap gap-3">
					{data?.features.map(({id, properties}) => (
						<span key={id}>
							{id}{" "}
							<b className="text-emerald-800">
								{Number(properties.free)}
							</b>
						</span>
					))}
				</div>
			</AsyncStatusRegion>
			<span className="ml-auto text-[12px] text-slate-600">
				Poll {data?.poll ?? 0} · Feature key{" "}
				{source?.featuresKey ?? "—"}
			</span>
			<button
				type="button"
				disabled={source?.isLoading}
				className="rounded-md bg-emerald-800 px-3 py-1.5 font-semibold text-white disabled:opacity-60"
				onClick={source?.refreshPaused ? refresh : pause}
			>
				{source?.refreshPaused ? "Resume" : "Freeze"}
			</button>
		</MapPanel>
	);
}

export default function LivePollingFreezeBoardDemo() {
	return (
		<Instance
			baseMapsightConfig={config}
			styleFunction={examplesStyle}
			createOptions={options}
		>
			<DockBoard />
		</Instance>
	);
}
