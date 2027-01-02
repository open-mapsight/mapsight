import {type ComponentProps, type ReactNode, useMemo} from "react";

import App from "@mapsight/ui/components/app";
import Instance from "@mapsight/ui/components/instance";
import DesktopViewToggleButton from "@mapsight/ui/components/view-toggle-button/desktop-button";
import createDefaultPlugins from "@mapsight/ui/plugins/browser-defaults";
import type {CreateOptions, PluginDefinition} from "@mapsight/ui/types";

import type {Definition} from "@mapsight/core/ol-proxy";

import {examplesStyle} from "../../shared/styles.ts";

type Props = Pick<CreateOptions, "components" | "uiState"> & {
	config: ComponentProps<typeof Instance>["baseMapsightConfig"];
	dependencies?: Definition[];
	createPlugins?: () => PluginDefinition[];
	children?: ReactNode;
};

// Use the same exclusive basemap picker on the map and below it.
export const splitBaseLayers = {
	show: {internal: true, external: true},
	internal: {splitBaseLayers: true},
	external: {splitBaseLayers: true},
};

export function LayerMap({
	config,
	components,
	uiState,
	dependencies,
	createPlugins,
	children,
}: Props) {
	// Browser plugins hold view state and must be fresh for each map instance.
	const options = useMemo<CreateOptions>(
		() => ({
			lang: "en",
			plugins: [
				...createDefaultPlugins({olProxy: {dependencies}}),
				...(createPlugins?.() ?? []),
			],
			components: uiState?.layerSwitcher
				? components
				: {MapOverlayTopRight: DesktopViewToggleButton, ...components},
			uiState: {map: {show: true}, searchInMap: false, ...uiState},
		}),
		[components, uiState, dependencies, createPlugins],
	);

	return (
		<Instance
			baseMapsightConfig={config}
			createOptions={options}
			styleFunction={examplesStyle}
		>
			{children}
			<App />
		</Instance>
	);
}
