import {features, map} from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {features as vectorLayer} from "@mapsight/ui/config/map/layers";
import useMapActions from "@mapsight/ui/hooks/useMapActions";

import {baseOsmLayer, bsView, fc, line, poly, pt} from "../../shared/geo.ts";
import {VectorMap, initialZoom} from "./vector-map.tsx";

const themes = [
	{theme: "Lagoon", ink: "#0f766e", area: "rgba(45, 212, 191, 0.3)"},
	{theme: "Blueprint", ink: "#1d4ed8", area: "rgba(96, 165, 250, 0.25)"},
	{theme: "Midnight", ink: "#a21caf", area: "rgba(30, 27, 75, 0.82)"},
];

const data = fc([
	poly(
		"west",
		[
			[
				[10.51, 52.274],
				[10.524, 52.276],
				[10.522, 52.268],
				[10.511, 52.267],
				[10.51, 52.274],
			],
		],
		{},
	),
	poly(
		"east",
		[
			[
				[10.531, 52.27],
				[10.544, 52.272],
				[10.542, 52.263],
				[10.529, 52.261],
				[10.531, 52.27],
			],
		],
		{},
	),
	line(
		"link",
		[
			[10.516, 52.271],
			[10.527, 52.269],
			[10.537, 52.266],
		],
		{},
	),
	pt("source", 10.516, 52.271, {}),
	pt("junction", 10.527, 52.269, {}),
	pt("sink", 10.537, 52.266, {}),
]);

const config = {
	...map(
		{
			osm: baseOsmLayer(),
			themed: vectorLayer(
				"themed",
				true,
				false,
				{},
				{style: "themed", ...themes[0]},
			),
		},
		bsView(initialZoom(14), 12, 17),
	),
	...features({themed: plain(data)}),
};

function ThemePicker() {
	const {setLayerStyle} = useMapActions();
	function apply(theme: (typeof themes)[number]) {
		setLayerStyle("themed", {style: "themed", ...theme});
	}
	return (
		<fieldset className="flex flex-wrap gap-4 bg-slate-50 px-4 py-3 text-[14px] font-medium">
			<legend className="sr-only">Network colours</legend>
			{themes.map((entry, index) => (
				<label
					key={entry.theme}
					className="flex items-center gap-1.5"
					style={{color: entry.ink}}
				>
					<input
						type="radio"
						name="theme"
						defaultChecked={index === 0}
						style={{accentColor: entry.ink}}
						onChange={() => apply(entry)}
					/>
					{entry.theme}
				</label>
			))}
		</fieldset>
	);
}

export default function NetworkThemes() {
	return (
		<VectorMap config={config}>
			<ThemePicker />
		</VectorMap>
	);
}
