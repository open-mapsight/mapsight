import LayerSwitcher from "@mapsight/ui/components/layer-switcher/index";
import DesktopViewToggleButton from "@mapsight/ui/components/view-toggle-button/desktop-button";
import * as config from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {features} from "@mapsight/ui/config/map/layers";

import {baseOsmLayer, bsView, fc, pt} from "../../shared/geo.ts";
import {LayerMap} from "./layer-map.tsx";

function checkpoint(id: string, title: string, group: string, visible = false) {
	return features(id, visible, false, {
		title,
		group,
		visibleInLayerSwitcher: true,
	});
}

const street = baseOsmLayer();
const baseConfig = {
	...config.map(
		{
			osm: {
				...street,
				metaData: {...street.metaData, visibleInLayerSwitcher: false},
			},
			water: checkpoint("water", "Water", "Runners", true),
			fruit: checkpoint("fruit", "Fruit", "Runners", true),
			drums: checkpoint("drums", "Drums", "Spectators"),
			stands: checkpoint("stands", "Grandstand", "Spectators"),
		},
		bsView(15),
	),
	...config.features({
		water: plain(
			fc([pt("tap", 10.526, 52.267, {mapsightIconId: "W/#0369a1"})]),
		),
		fruit: plain(
			fc([pt("banana", 10.532, 52.27, {mapsightIconId: "F/#15803d"})]),
		),
		drums: plain(
			fc([pt("band", 10.531, 52.268, {mapsightIconId: "D/#be123c"})]),
		),
		stands: plain(
			fc([pt("seats", 10.523, 52.266, {mapsightIconId: "G/#7c3aed"})]),
		),
	}),
};

function RaceLayers() {
	return (
		<div className="pointer-events-auto m-3 rounded bg-white p-3 text-sm shadow">
			<LayerSwitcher />
		</div>
	);
}

export default function Marathon() {
	return (
		<LayerMap
			config={baseConfig}
			components={{
				MapOverlayTopLeft: RaceLayers,
				MapOverlayTopRight: DesktopViewToggleButton,
			}}
			uiState={{
				layerSwitcher: {
					internal: {splitBaseLayers: true, collapsibleGroups: true},
				},
			}}
		/>
	);
}
