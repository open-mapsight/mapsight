import {useEffect, useMemo, useState} from "react";
import {useSelector, useStore} from "react-redux";

import Instance from "@mapsight/ui/components/instance";
import {features, map} from "@mapsight/ui/config";
import {FEATURE_SOURCES} from "@mapsight/ui/config/constants/controllers";
import {xhrJson} from "@mapsight/ui/config/feature/sources";
import {interactiveFeatures} from "@mapsight/ui/config/map/layers";
import createDefaultPlugins from "@mapsight/ui/plugins/browser-defaults";

import {set} from "@mapsight/core/lib/base/actions";
import {load} from "@mapsight/core/lib/feature-sources/actions";
import {
	type MemoryFeatureSourceCache,
	createMemoryFeatureSourceCache,
	documentCacheKeyMatchesUrl,
	purgeDocumentCacheEntries,
	warmFeatureSourceUrl,
} from "@mapsight/core/lib/feature-sources/cache";
import type {FeatureSourcesState} from "@mapsight/core/lib/feature-sources/types";
import {whenFeatureSourceSettled} from "@mapsight/core/lib/feature-sources/when-settled";
import type {EnhancedStore} from "@mapsight/core/types";

import {baseOsmLayer, bsView, fc, pt} from "../../shared/geo.ts";
import {examplesStyle} from "../../shared/styles.ts";
import {MapPanel} from "./map-panel.tsx";
import {delay, fixtureUrl, useMockFeeds} from "./mock-feeds.ts";

const districts = [
	{name: "Innenstadt", lon: 10.525, lat: 52.264, icon: "fa-building/#0369a1"},
	{name: "Westring", lon: 10.495, lat: 52.262, icon: "fa-tree/#15803d"},
	{name: "Ostring", lon: 10.548, lat: 52.267, icon: "fa-school/#7c3aed"},
	{name: "Nordstadt", lon: 10.529, lat: 52.284, icon: "fa-warehouse/#c2410c"},
].map(({name, lon, lat, icon}) => ({
	name,
	url: fixtureUrl(name),
	data: fc(
		Array.from({length: 6}, (_, i) => {
			const angle = (i * Math.PI) / 3;
			return pt(
				`${name}-${i}`,
				lon + Math.cos(angle) * 0.0055,
				lat + Math.sin(angle) * 0.0036,
				{
					mapsightIconId: icon,
					markerCaption: `${name} ${i + 1}`,
				},
			);
		}),
	),
}));

const config = {
	...map(
		{
			osm: baseOsmLayer(),
			district: interactiveFeatures("district", true, {}, "features", {
				fitAllFeaturesInView: true,
				fitFeaturesInViewOptions: {
					padding: [45, 45, 45, 45],
					maxZoom: 15,
					duration: 300,
					skipIfInView: false,
				},
			}),
		},
		bsView(13),
	),
	...features({district: xhrJson(districts[0]!.url)}),
};

function CacheBar({cache}: {cache: MemoryFeatureSourceCache}) {
	const store = useStore() as EnhancedStore;
	const source = useSelector(
		(s: {featureSources: FeatureSourcesState}) => s.featureSources.district,
	);
	const [requests, setRequests] = useState(0);
	const [keys, setKeys] = useState<string[]>([]);

	useMockFeeds(
		Object.fromEntries(
			districts.map(({url, data}) => [
				url,
				async () => {
					setRequests((n) => n + 1);
					await delay(300);
					return Response.json(data, {
						headers: {"Cache-Control": "public, max-age=300"},
					});
				},
			]),
		),
	);

	useEffect(() => {
		const abort = new AbortController();
		void whenFeatureSourceSettled(store, FEATURE_SOURCES, "district", {
			signal: abort.signal,
		}).then(({status}) => {
			if (status === "settled") setKeys(cache.keys());
		});
		return () => abort.abort();
	}, [cache, store, source?.url]);

	async function warm(url: string) {
		await warmFeatureSourceUrl(cache, url);
		setKeys(cache.keys());
	}

	function open(url: string) {
		store.dispatch(set([FEATURE_SOURCES, "district", "url"], url));
		void store.dispatch(load(FEATURE_SOURCES, "district"));
	}

	async function clear() {
		await purgeDocumentCacheEntries(cache);
		setKeys(cache.keys());
	}

	return (
		<MapPanel>
			{districts.map(({name, url}) => (
				<button
					key={url}
					type="button"
					aria-pressed={source?.url === url}
					className="rounded-md border border-slate-300 px-3 py-1.5 font-semibold aria-pressed:border-emerald-800 aria-pressed:bg-emerald-800 aria-pressed:text-white"
					onMouseEnter={() => void warm(url)}
					onFocus={() => void warm(url)}
					onClick={() => open(url)}
				>
					{name}{" "}
					{keys.some((key) => documentCacheKeyMatchesUrl(key, url)) &&
						"✓"}
				</button>
			))}
			<span className="ml-auto text-slate-600" aria-live="polite">
				{source?.isLoading ? "Loading…" : `${keys.length} cached`} ·
				Origin requests {requests}
			</span>
			<button
				type="button"
				className="rounded-md border border-rose-300 bg-rose-50 px-3 py-1.5 text-rose-800"
				onClick={() => void clear()}
			>
				Clear cache
			</button>
		</MapPanel>
	);
}

export default function HoverWarmingCachePurgeDemo() {
	const [cache] = useState(createMemoryFeatureSourceCache);
	const options = useMemo(
		() => ({
			lang: "en",
			plugins: createDefaultPlugins(),
			featureSourceCache: cache,
			uiState: {map: {show: true}},
		}),
		[cache],
	);
	return (
		<Instance
			baseMapsightConfig={config}
			styleFunction={examplesStyle}
			createOptions={options}
		>
			<CacheBar cache={cache} />
		</Instance>
	);
}
