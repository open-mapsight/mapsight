import {useEffect, useMemo, useState} from "react";

import App from "@mapsight/ui/components/app";
import Instance from "@mapsight/ui/components/instance";
import {featureList, features, map} from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {interactiveFeatures} from "@mapsight/ui/config/map/layers";
import {
	getDocumentLanguage,
	registerTranslations,
	setDocumentLanguage,
} from "@mapsight/ui/helpers/i18n";
import createDefaultPlugins from "@mapsight/ui/plugins/browser-defaults";
import type {CreateOptions} from "@mapsight/ui/types";

import {baseOsmLayer, bsView, fc, pt} from "../../shared/geo.ts";
import {examplesStyle} from "../../shared/styles.ts";

// Unspecified messages fall back to the primary language, en or de.
registerTranslations({
	"en-x-ev": {
		"ui.feature-list.query-input.placeholder": "Search charging stations",
		"ui.feature-list.filter.status": "{n} of {total} charging stations",
		"ui.feature-list.filter.empty": "No charging stations found",
		"ui.feature-list.content.noEntries": "No charging stations found",
	},
	"de-x-ev": {
		"ui.feature-list.query-input.placeholder": "Ladestationen suchen",
		"ui.feature-list.filter.status": "{n} von {total} Ladestationen",
		"ui.feature-list.filter.empty": "Keine Ladestationen gefunden",
		"ui.feature-list.content.noEntries": "Keine Ladestationen gefunden",
	},
});

function station(name: string, lon: number, lat: number, power: number) {
	return pt(name, lon, lat, {
		name,
		mapsightIconId: "charging-station/#0f766e",
		listInformation: `${power} kW`,
		description: `${power} kW`,
	});
}

const stations = fc([
	station("Schloss", 10.525, 52.269, 300),
	station("Campus", 10.538, 52.274, 150),
	station("Hauptbahnhof", 10.514, 52.261, 50),
	station("Prinzpark", 10.544, 52.257, 22),
]);
const config = {
	...map(
		{osm: baseOsmLayer(), stations: interactiveFeatures("stations", true)},
		bsView(13),
	),
	...features({stations: plain(stations)}),
	...featureList("stations", true),
};

export default function ChargingDirectoryDemo() {
	const [lang, setLang] = useState("en");
	const [original] = useState(getDocumentLanguage);
	const locale = `${lang}-x-ev`;
	const options = useMemo<CreateOptions>(
		() => ({
			lang: locale,
			plugins: createDefaultPlugins(),
			components: {MapOverlayTopRight: () => null},
			uiState: {
				map: {show: true},
				list: {show: true, filterControl: true, sortControl: false},
				searchInMap: false,
				pageTitle: {show: false},
			},
		}),
		[locale],
	);

	// The language plugin sets a page-wide value. Restore the host on unmount.
	useEffect(() => {
		setDocumentLanguage(locale);
		return () => {
			if (getDocumentLanguage() === locale) setDocumentLanguage(original);
		};
	}, [locale, original]);

	return (
		<div lang={lang} className="md:[&_.ms3-map-wrapper]:min-h-[340px]!">
			<div className="flex items-center justify-between bg-teal-950 p-4 text-white">
				<strong className="text-lg">
					{lang === "en" ? "Charging stations" : "Ladestationen"}
				</strong>
				<select
					aria-label={lang === "en" ? "Language" : "Sprache"}
					value={lang}
					onChange={(e) => setLang(e.target.value)}
					className="rounded-md bg-white px-3 py-2 font-semibold text-teal-950"
				>
					<option lang="en" value="en">
						English
					</option>
					<option lang="de" value="de">
						Deutsch
					</option>
				</select>
			</div>
			<Instance
				key={lang}
				baseMapsightConfig={config}
				createOptions={options}
				styleFunction={examplesStyle}
			>
				<App />
			</Instance>
		</div>
	);
}
