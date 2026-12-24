import {type ComponentProps, useEffect, useId, useMemo} from "react";
import {useSelector} from "react-redux";
import {useSearchParams} from "react-router-dom";

import App from "@mapsight/ui/components/app";
import PointInputControls from "@mapsight/ui/components/point-input";
import * as config from "@mapsight/ui/config";
import {
	metaData,
	metaDataWithAttributionHtml,
	osm,
} from "@mapsight/ui/config/map/layers";
import createDefaultPlugins from "@mapsight/ui/plugins/browser-defaults";
import {configureReactModalAppElement} from "@mapsight/ui/react-modal-app-element";
import type {CreateOptions} from "@mapsight/ui/types";

import type {FeatureSourceState} from "@mapsight/core/lib/feature-sources/types";
import EditorMixin from "@mapsight/core/mixins/EditorMixin";
import type {Definition} from "@mapsight/core/ol-proxy";
import {di} from "@mapsight/core/ol-proxy";
import DrawInteraction from "@mapsight/core/ol-proxy/definitions/interaction/DrawInteraction";
import ModifyInteraction from "@mapsight/core/ol-proxy/definitions/interaction/ModifyInteraction";
import TranslateInteraction from "@mapsight/core/ol-proxy/definitions/interaction/TranslateInteraction";

import styleFunction from "../../generated/mapsight-vector-styles/demo.js";
import {osmTileUrl} from "../../osm-tile-url.ts";
import {UiDemoShell} from "./ui-demo-shell.tsx";

const EDITOR = "pointInput";
const SOURCE_ID = `${EDITOR}_featureSource`;

const baseMapsightConfig = config.map(
	{
		osm: osm(
			osmTileUrl,
			true,
			metaDataWithAttributionHtml(
				metaData("OSM", null, true, false, true, "Karte"),
				'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>-Mitwirkende',
			),
		),
	},
	config.mapView(
		config.mapViewCenter(1171479, 6848253),
		config.mapViewExtent(1097392, 6789091, 1240635, 6895797),
		15,
		10,
		18,
	),
);

type ControlOptions = Pick<
	ComponentProps<typeof PointInputControls>,
	"visibility" | "help" | "layout"
>;

const optionChoices = {
	visibility: ["always", "keyboard"],
	help: ["dialog", "inline", "none"],
	layout: ["card", "compact"],
} as const;

const createOptions = (controlOptions: ControlOptions): CreateOptions => ({
	plugins: [
		...createDefaultPlugins(),
		[
			"pointEditor",
			{
				// A single-point editor; pointer clicks and the keyboard
				// controls write to the same feature source.
				afterCreate({store}) {
					if (!store) return;
					di.injectDefinitions([
						DrawInteraction as Definition,
						ModifyInteraction as Definition,
						TranslateInteraction as Definition,
					]);
					new EditorMixin(store, EDITOR, {
						displayStyle: "pointInput",
						drawStyle: "draw",
						draw: {
							active: true,
							type: "Point",
							replacePrevious: true,
						},
					});
				},
			},
		],
	],
	imagesUrl: "/img/",
	components: {
		MapOverlayTopRight: () => (
			<PointInputControls
				featureSourceId={SOURCE_ID}
				{...controlOptions}
			/>
		),
	},
	uiState: {
		map: {show: true},
		list: {show: false},
	},
});

function pick<T extends string>(
	value: string | null,
	choices: readonly T[],
): T | undefined {
	return choices.find((choice) => choice === value);
}

/** Switches the `PointInputControls` options through the query string. */
function ControlOptionsForm({
	params,
	onChange,
}: {
	params: URLSearchParams;
	onChange: (name: string, value: string) => void;
}) {
	return (
		<form
			className="point-input-demo__options"
			aria-label="Point input options"
			onSubmit={(event) => event.preventDefault()}
		>
			{Object.entries(optionChoices).map(([name, choices]) => (
				<label key={name}>
					{name}
					<select
						value={params.get(name) ?? choices[0]}
						onChange={(event) => onChange(name, event.target.value)}
					>
						{choices.map((choice) => (
							<option key={choice}>{choice}</option>
						))}
					</select>
				</label>
			))}
		</form>
	);
}

/** What a host form observer would store for this editor. */
function StoredValue() {
	const headingId = useId();
	const data = useSelector(
		(state: {featureSources?: Record<string, FeatureSourceState>}) =>
			state.featureSources?.[SOURCE_ID]?.data,
	);
	const features = data?.features ?? [];
	return (
		<section
			aria-labelledby={headingId}
			className="point-input-demo__value"
		>
			<h2 id={headingId}>Stored value</h2>
			<p>
				The editor source after a click or keyboard confirmation, as a
				host form field would receive it.
			</p>
			<pre>
				{features.length
					? JSON.stringify(data, null, 2)
					: "No point set yet."}
			</pre>
		</section>
	);
}

export function PointInputPage() {
	useEffect(() => configureReactModalAppElement("#root"), []);
	const [params, setParams] = useSearchParams();
	const visibility = pick(params.get("visibility"), optionChoices.visibility);
	const help = pick(params.get("help"), optionChoices.help);
	const layout = pick(params.get("layout"), optionChoices.layout);
	const options = useMemo(
		() => createOptions({visibility, help, layout}),
		[visibility, help, layout],
	);
	return (
		<UiDemoShell
			key={`${visibility}-${help}-${layout}`}
			baseMapsightConfig={baseMapsightConfig}
			createOptions={options}
			styleFunction={styleFunction}
			mergeDefaultPlugins={false}
			controls={
				<ControlOptionsForm
					params={params}
					onChange={(name, value) =>
						setParams(
							(previous) => {
								const next = new URLSearchParams(previous);
								next.set(name, value);
								return next;
							},
							{replace: true},
						)
					}
				/>
			}
		>
			<App />
			<StoredValue />
		</UiDemoShell>
	);
}
