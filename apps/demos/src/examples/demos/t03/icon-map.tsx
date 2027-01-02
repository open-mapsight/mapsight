import {type ComponentProps, type ReactNode, useMemo} from "react";

import App from "@mapsight/ui/components/app";
import Instance from "@mapsight/ui/components/instance";
import createDefaultPlugins from "@mapsight/ui/plugins/browser-defaults";
import type {CreateOptions} from "@mapsight/ui/types";

import {examplesStyle} from "../../shared/styles.ts";

type Props = {
	config: ComponentProps<typeof Instance>["baseMapsightConfig"];
	showLayers?: boolean;
	children?: ReactNode;
};

// Keep controls inside the instance so they can dispatch to its feature sources.
export function IconMap({config, showLayers, children}: Props) {
	const options = useMemo<CreateOptions>(
		() => ({
			plugins: createDefaultPlugins(),
			lang: "en",
			imagesUrl: "/img/",
			components: showLayers ? {} : {MapOverlayTopRight: () => null},
			uiState: {
				map: {show: true},
				embeddedMap: true,
				searchInMap: false,
				pageTitle: {show: false},
			},
		}),
		[showLayers],
	);

	return (
		<Instance
			baseMapsightConfig={config}
			createOptions={options}
			styleFunction={examplesStyle}
		>
			<div className="flex h-full flex-col">
				{children && (
					<div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 bg-slate-50 p-2 text-[14px] text-slate-800">
						{children}
					</div>
				)}
				{/* Fit the map and its border below the toolbar, even when controls wrap. */}
				<div className="min-h-0 flex-1 [container-type:size] [--ms3-map-max-height-default:calc(100cqh-2px)]">
					<App />
				</div>
			</div>
		</Instance>
	);
}
