import "./places.css";

import {type ComponentProps, type ReactNode, useMemo} from "react";

import App from "@mapsight/ui/components/app";
import Instance from "@mapsight/ui/components/instance";
import {interactiveFeatures, metaData} from "@mapsight/ui/config/map/layers";
import createDefaultPlugins from "@mapsight/ui/plugins/browser-defaults";
import type {CreateOptions} from "@mapsight/ui/types";

import {examplesStyle} from "../../shared/styles.ts";

export function placesLayer(sourceId: string, title: string) {
	return interactiveFeatures(sourceId, true, metaData(title, null, true));
}

type Props = {
	config: ComponentProps<typeof Instance>["baseMapsightConfig"];
	options: CreateOptions;
	children?: ReactNode;
};

// The map and list share an instance. A custom toolbar can use its store too.
export function PlacesMap({config, options, children}: Props) {
	const createOptions = useMemo<CreateOptions>(
		() => ({
			lang: "en",
			imagesUrl: "/img/",
			plugins: createDefaultPlugins(),
			...options,
			uiState: {
				map: {show: true},
				searchInMap: false,
				pageTitle: {show: false},
				...options.uiState,
				list: {
					show: true,
					sortControl: false,
					filterControl: false,
					...options.uiState?.list,
				},
			},
		}),
		[options],
	);

	return (
		<Instance
			baseMapsightConfig={config}
			createOptions={createOptions}
			styleFunction={examplesStyle}
		>
			<div className="t01-places">
				{children}
				<App />
			</div>
		</Instance>
	);
}
