import {useEffect, useMemo, useRef, useState} from "react";

import App from "@mapsight/ui/components/app";
import Instance from "@mapsight/ui/components/instance";
import {featureList, features, map} from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {interactiveFeatures, metaData} from "@mapsight/ui/config/map/layers";
import createDefaultPlugins from "@mapsight/ui/plugins/browser-defaults";
import type {CreateOptions} from "@mapsight/ui/types";

import {baseOsmLayer, bsView, fc, pt} from "../../shared/geo.ts";
import {examplesStyle} from "../../shared/styles.ts";

function service(
	id: string,
	lon: number,
	lat: number,
	group: string,
	name: string,
	access: string,
) {
	return pt(id, lon, lat, {
		name,
		group,
		listInformation: access,
		description: access,
		mapsightIconId: `${id}/#4338ca`,
	});
}

const directory = fc([
	service(
		"C1",
		10.526,
		52.268,
		"City services",
		"Town hall",
		"Induction loop at reception",
	),
	service(
		"C2",
		10.534,
		52.272,
		"City services",
		"Public library",
		"Braille terminals upstairs",
	),
	service(
		"H1",
		10.517,
		52.263,
		"Health",
		"Municipal clinic",
		"Step-free entrance on the west side",
	),
	service(
		"H2",
		10.543,
		52.258,
		"Health",
		"Mobility center",
		"Sign language appointments on Thursdays",
	),
]);
const config = {
	...map(
		{
			osm: baseOsmLayer(),
			civic: interactiveFeatures(
				"civic",
				true,
				metaData("Civic services", null, true),
			),
		},
		bsView(13),
	),
	...features({civic: plain(directory)}),
	...featureList("civic", true),
};

// Observe only the embedded app so the outline never includes itself.
function HeadingOutline({
	root,
}: {
	root: React.RefObject<HTMLDivElement | null>;
}) {
	const [headings, setHeadings] = useState<{tag: string; text: string}[]>([]);

	useEffect(() => {
		const host = root.current;
		if (!host) return;
		const scan = () => {
			const nodes = host.querySelectorAll("h1,h2,h3,h4,h5,h6");
			setHeadings(
				Array.from(nodes, (node) => ({
					tag: node.localName,
					text: node.textContent.trim(),
				})),
			);
		};
		scan();
		const observer = new MutationObserver(scan);
		observer.observe(host, {
			childList: true,
			subtree: true,
			characterData: true,
		});
		return () => observer.disconnect();
	}, [root]);

	return (
		<aside className="order-first bg-indigo-950 p-4 text-white md:order-last">
			<strong>Live heading outline</strong>
			<ol className="mt-3 space-y-2 font-mono text-sm text-indigo-100">
				{headings.map(({tag, text}, index) => (
					<li
						key={index}
						style={{paddingLeft: (Number(tag[1]) - 2) * 12}}
					>
						{tag} · {text}
					</li>
				))}
			</ol>
		</aside>
	);
}

export default function HeadingLevelsDemo() {
	const [baseLevel, setBaseLevel] = useState<2 | 3>(2);
	const root = useRef<HTMLDivElement>(null);
	const options = useMemo<CreateOptions>(
		() => ({
			lang: "en",
			plugins: createDefaultPlugins(),
			future: {v8_automaticHeadings: true},
			headings: {baseLevel},
			uiState: {
				title: "Civic directory",
				skipLinks: true,
				pageTitle: {show: true},
				map: {show: true},
				searchInMap: false,
				list: {
					show: true,
					renderGroupAs: "auto",
					filterControl: false,
					sortControl: false,
				},
			},
		}),
		[baseLevel],
	);

	return (
		<>
			<div className="flex flex-wrap items-center gap-3 bg-indigo-50 p-4 text-indigo-950">
				<strong>Base heading</strong>
				{([2, 3] as const).map((level) => (
					<button
						key={level}
						type="button"
						aria-pressed={level === baseLevel}
						className="rounded-md bg-white px-3 py-2 font-mono aria-pressed:bg-indigo-700 aria-pressed:text-white"
						onClick={() => setBaseLevel(level)}
					>
						h{level}
					</button>
				))}
				<span>Press Tab to reach the skip links.</span>
			</div>
			<div className="grid md:grid-cols-[minmax(0,1fr)_20rem]">
				<div
					ref={root}
					className="md:[&_.ms3-map-wrapper]:min-h-[340px]!"
				>
					<Instance
						key={baseLevel}
						baseMapsightConfig={config}
						createOptions={options}
						styleFunction={examplesStyle}
					>
						<App />
					</Instance>
				</div>
				<HeadingOutline root={root} />
			</div>
		</>
	);
}
