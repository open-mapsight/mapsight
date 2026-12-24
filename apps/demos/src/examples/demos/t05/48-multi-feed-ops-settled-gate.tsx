import {useEffect, useRef, useState} from "react";
import {useStore} from "react-redux";

import Instance from "@mapsight/ui/components/instance";
import {features, map} from "@mapsight/ui/config";
import {FEATURE_SOURCES} from "@mapsight/ui/config/constants/controllers";
import {xhrJson} from "@mapsight/ui/config/feature/sources";
import {interactiveFeatures} from "@mapsight/ui/config/map/layers";
import useFeatureSourceLoadState from "@mapsight/ui/hooks/useFeatureSourceLoadState";
import createDefaultPlugins from "@mapsight/ui/plugins/browser-defaults";

import {load} from "@mapsight/core/lib/feature-sources/actions";
import {whenFeatureSourcesSettled} from "@mapsight/core/lib/feature-sources/when-settled";
import type {EnhancedStore} from "@mapsight/core/types";

import {baseOsmLayer, bsView, fc, pt} from "../../shared/geo.ts";
import {examplesStyle} from "../../shared/styles.ts";
import {MapPanel} from "./map-panel.tsx";
import {delay, fixtureUrl, useMockFeeds} from "./mock-feeds.ts";

const feeds = [
	{id: "Roadworks", icon: "baustelle", ms: 350, lat: 52.28},
	{id: "Gritting", icon: "fa-snowflake/#0369a1", ms: 800, lat: 52.269},
	{id: "Air", icon: "fa-cloud-sun/#047857", ms: 1400, lat: 52.258},
];
const ids = feeds.map(({id}) => id);

const config = {
	...map(
		{
			osm: baseOsmLayer(),
			...Object.fromEntries(
				ids.map((id) => [id, interactiveFeatures(id, true)]),
			),
		},
		bsView(13),
	),
	...features(
		Object.fromEntries(ids.map((id) => [id, xhrJson(fixtureUrl(id))])),
	),
};
const options = {
	lang: "en",
	plugins: createDefaultPlugins(),
	uiState: {map: {show: true}},
};

function FeedBadge({id}: {id: string}) {
	const status = useFeatureSourceLoadState(id);
	return (
		<span
			className="rounded-full bg-slate-100 px-3 py-1 font-medium text-slate-600 data-[state=ok]:bg-emerald-100 data-[state=ok]:text-emerald-900 data-[state=error]:bg-rose-100 data-[state=error]:text-rose-900"
			data-state={status}
		>
			{id} · {status}
		</span>
	);
}

function FeedControls() {
	const store = useStore() as EnhancedStore;
	const [failAir, setFailAir] = useState(false);
	const [summary, setSummary] = useState("Refresh to check all three feeds.");
	const [waiting, setWaiting] = useState(false);
	const pending = useRef<AbortController | null>(null);
	useEffect(() => () => pending.current?.abort(), []);

	useMockFeeds(
		Object.fromEntries(
			feeds.map(({id, icon, ms, lat}) => [
				fixtureUrl(id),
				async () => {
					await delay(ms);
					if (id === "Air" && failAir)
						return new Response(null, {status: 503});
					const points = Array.from({length: 5}, (_, i) =>
						pt(
							`${id}-${i}`,
							10.494 + i * 0.016,
							lat + Math.sin(i) * 0.003,
							{mapsightIconId: icon},
						),
					);
					return Response.json(fc(points));
				},
			]),
		),
	);

	async function refresh() {
		setWaiting(true);
		const abort = new AbortController();
		pending.current = abort;
		// Subscribe before forcing fresh loads so yesterday's success cannot satisfy the wait.
		const done = whenFeatureSourcesSettled(store, FEATURE_SOURCES, ids, {
			after: "next-completion",
			timeoutMs: 6000,
			signal: abort.signal,
		});
		for (const id of ids)
			void store.dispatch(
				load(FEATURE_SOURCES, id, {forceRefresh: true}),
			);
		const {status, sources} = await done;
		if (status === "aborted") return;
		const fresh = ids.filter((id) => sources[id] === "ok").length;
		setSummary(
			status === "timeout"
				? "Refresh timed out."
				: fresh === ids.length
					? "All three feeds are up to date."
					: `${fresh} of 3 feeds updated. Failed feeds keep their last markers.`,
		);
		setWaiting(false);
	}

	return (
		<MapPanel>
			{ids.map((id) => (
				<FeedBadge key={id} id={id} />
			))}
			<label className="flex items-center gap-2">
				<input
					type="checkbox"
					checked={failAir}
					disabled={waiting}
					onChange={(e) => setFailAir(e.target.checked)}
				/>
				Simulate air feed error (503)
			</label>
			<button
				type="button"
				className="rounded-md bg-emerald-800 px-3 py-1.5 font-semibold text-white disabled:opacity-60"
				disabled={waiting}
				onClick={() => void refresh()}
			>
				Refresh all
			</button>
			<span className="text-slate-600" role="status">
				{waiting ? "Waiting for all three feeds…" : summary}
			</span>
		</MapPanel>
	);
}

export default function MultiFeedOpsSettledGateDemo() {
	return (
		<Instance
			baseMapsightConfig={config}
			styleFunction={examplesStyle}
			createOptions={options}
		>
			<FeedControls />
		</Instance>
	);
}
