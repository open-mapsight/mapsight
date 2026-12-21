import "@mapsight/count-aggregator-ui/styles.css";

import {useEffect, useMemo} from "react";

import type {StationType} from "@mapsight/count-aggregator-api";
import {
	type SmartCityMetricsOptions,
	createSmartCityMetricsPartialContentPlugin,
	mountSmartCityMetrics,
} from "@mapsight/count-aggregator-ui";
import * as config from "@mapsight/ui/config";
import {FEATURE_SELECTIONS} from "@mapsight/ui/config/constants/controllers";
import {FEATURE_SELECTION_SELECT} from "@mapsight/ui/config/feature/selections";
import {plain} from "@mapsight/ui/config/feature/sources";
import {interactiveFeatures} from "@mapsight/ui/config/map/layers";
import createDefaultPlugins from "@mapsight/ui/plugins/browser-defaults";
import type {CreateOptions} from "@mapsight/ui/types";

import {selectExclusively} from "@mapsight/core/lib/feature-selections/actions";

import type {SimpleGeoJsonFeature, bsView} from "../../shared/geo.ts";
import {baseOsmLayer, fc} from "../../shared/geo.ts";
import {SMART_CITY_API} from "../../shared/smart-city-mock.ts";
import {examplesStyle} from "../../shared/styles.ts";

// Only interpolate the fixed labels and icons defined in these examples.
export function metric(
	type: StationType,
	id: number,
	label: string,
	icon: string,
) {
	return `<div class="js-ms3-smart-city-metric" data-ms3-station-type="${type}" data-ms3-station-id="${id}" data-ms3-station-label="${label}" data-ms3-mapsight-icon-id="${icon}"></div>`;
}

export function stationMap(
	features: SimpleGeoJsonFeature[],
	view: ReturnType<typeof bsView>,
) {
	const sources = config.features({stations: plain(fc(features))});
	const baseMapsightConfig = {
		...config.map(
			{
				osm: baseOsmLayer(),
				stations: interactiveFeatures(
					"stations",
					true,
					{},
					"features",
					{
						fitFeaturesInViewSelections: [],
						keepFeaturesInViewSelections: [],
					},
				),
			},
			view,
		),
		...sources,
		...config.featureList("stations", true),
	};
	return {
		firstId: features[0]?.id,
		mapProps: {baseMapsightConfig, styleFunction: examplesStyle},
	};
}

// Browser plugins track the mounted instance's breakpoints and event listeners.
export function useStationOptions(
	firstId?: string,
	metrics?: SmartCityMetricsOptions | null,
) {
	useEffect(() => {
		if (metrics !== null)
			return () => queueMicrotask(() => mountSmartCityMetrics(null));
	}, [metrics]);

	return useMemo<CreateOptions>(() => {
		const plugins = createDefaultPlugins();
		plugins.push(["featureDeepLink", null]);
		// Select after the feature detail listeners have mounted, including in the mobile list.
		if (firstId) {
			plugins.push([
				"showFirstStation",
				{
					afterRender({store}) {
						store?.dispatch(
							selectExclusively(
								FEATURE_SELECTIONS,
								FEATURE_SELECTION_SELECT,
								firstId,
							),
						);
					},
				},
			]);
		}
		if (metrics !== null) {
			plugins.push([
				"smartCityMetrics",
				createSmartCityMetricsPartialContentPlugin({
					apiBaseUrl: SMART_CITY_API,
					showMetricIcons: true,
					...metrics,
				}),
			]);
		}
		return {
			lang: "en",
			imagesUrl: "/img/",
			plugins,
			components: {MapOverlayTopRight: () => null},
			uiState: {
				map: {show: true},
				list: {show: true, selectOnClick: "mainAndIcon"},
				searchInMap: false,
				pageTitle: {show: false},
				viewToggle: {show: false},
			},
		};
	}, [firstId, metrics]);
}
