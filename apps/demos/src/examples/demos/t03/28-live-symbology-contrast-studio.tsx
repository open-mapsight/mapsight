import {useState} from "react";

import {
	type IconVariant,
	formatMapsightIcon,
	pickContrastForeground,
} from "@mapsight/traffic-style/icon";
import * as config from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {interactiveFeatures} from "@mapsight/ui/config/map/layers";
import useFeatureSourceActions from "@mapsight/ui/hooks/useFeatureSourceActions";
import {useMapsightIcon} from "@mapsight/ui/hooks/useMapsightIcon";

import {BS_LON_LAT, baseOsmLayer, bsView, fc, pt} from "../../shared/geo.ts";
import {IconMap} from "./icon-map.tsx";

const initialColor = "#1d4ed8";
const variants: IconVariant[] = ["default", "small", "xsmall", "plain"];

function icon(background: string) {
	return formatMapsightIcon({
		pictogram: "charging-station",
		colors: {background},
	});
}

const pin = pt("charger", ...BS_LON_LAT, {
	name: "Charger preview",
	mapsightIconId: icon(initialColor),
});

function Preview({id, variant}: {id: string; variant: IconVariant}) {
	const {src, bitmap} = useMapsightIcon(id, variant);
	return (
		<span className="inline-flex min-w-9 justify-center">
			{src && bitmap && (
				<img
					alt={variant}
					title={variant}
					src={src}
					width={bitmap.logicalWidth}
					height={bitmap.logicalHeight}
				/>
			)}
		</span>
	);
}

function Palette() {
	const {updateFeatureProperty} = useFeatureSourceActions("studio");
	const [color, setColor] = useState(initialColor);

	function paint(next: string) {
		setColor(next);
		updateFeatureProperty("charger", "mapsightIconId", icon(next));
	}

	return (
		<>
			<label className="flex items-center gap-2 font-semibold">
				Fill
				<input
					type="color"
					value={color}
					onChange={(event) => paint(event.target.value)}
				/>
			</label>
			{[initialColor, "#facc15", "#be123c", "#6ee7b7"].map((fill) => (
				<button
					type="button"
					key={fill}
					onClick={() => paint(fill)}
					className="h-6 w-6 cursor-pointer rounded-full aria-pressed:ring-2 aria-pressed:ring-slate-800 aria-pressed:ring-offset-2"
					style={{backgroundColor: fill}}
					aria-label={fill}
					aria-pressed={fill === color}
				/>
			))}
			<output>
				Auto foreground <code>{pickContrastForeground(color)}</code>
			</output>
			<div className="flex items-center gap-1">
				{variants.map((variant) => (
					<Preview key={variant} variant={variant} id={icon(color)} />
				))}
			</div>
		</>
	);
}

const baseConfig = {
	...config.map(
		{osm: baseOsmLayer(), studio: interactiveFeatures("studio", true)},
		bsView(15),
	),
	...config.features({studio: plain(fc([pin]))}),
};

export default function IconContrast() {
	return (
		<IconMap config={baseConfig}>
			<Palette />
		</IconMap>
	);
}
