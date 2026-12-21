import {useState} from "react";

import {
	type CountAggregatorLocale,
	CountAggregatorWizard,
	smartCityCountAggregatorTheme,
} from "@mapsight/count-aggregator-ui";

import {CityShell} from "./city-shell.tsx";

const colors = {
	Harbor: "#075985",
	Forest: "#166534",
	Cranberry: "#9f1239",
	Plum: "#6b21a8",
};

export default function ThemedPortal() {
	const [primary, setPrimary] = useState(colors.Harbor);
	const [locale, setLocale] = useState<CountAggregatorLocale>("en");
	const theme = {
		...smartCityCountAggregatorTheme,
		colors: {
			...smartCityCountAggregatorTheme.colors,
			primary,
			primaryHover: "#0f172a",
		},
		chartColors: [primary, "#b45309"],
	};

	return (
		<>
			<div className="flex flex-wrap justify-between gap-3 bg-slate-50 p-3">
				<div className="flex flex-wrap gap-2">
					{Object.entries(colors).map(([name, value]) => (
						<button
							key={name}
							type="button"
							onClick={() => setPrimary(value)}
							aria-pressed={primary === value}
							className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1 font-medium aria-pressed:border-slate-900"
						>
							<span
								className="size-3 rounded-full"
								style={{backgroundColor: value}}
							/>
							{name}
						</button>
					))}
				</div>
				<div className="flex">
					{(["de", "en"] as const).map((lang) => (
						<button
							key={lang}
							type="button"
							onClick={() => setLocale(lang)}
							aria-pressed={locale === lang}
							className="rounded px-3 py-1 font-bold aria-pressed:bg-slate-900 aria-pressed:text-white"
						>
							{lang === "de" ? "Deutsch" : "English"}
						</button>
					))}
				</div>
			</div>
			<article lang={locale}>
				<header
					className="px-5 py-4 text-white"
					style={{backgroundColor: primary}}
				>
					<p className="text-xs tracking-widest uppercase">
						{locale === "de"
							? "Stadtportal · Mobilität"
							: "City portal · Mobility"}
					</p>
					<h2 className="text-xl font-bold">
						{locale === "de"
							? "Radverkehr in Braunschweig"
							: "Cycling in Braunschweig"}
					</h2>
				</header>
				<CityShell className="p-5" locale={locale} theme={theme}>
					<CountAggregatorWizard
						appId="bicycleSensorTotal"
						initialSelectedStationIds={[1, 3]}
					/>
				</CityShell>
			</article>
		</>
	);
}
