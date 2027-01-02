import {type ComponentProps, type ReactNode, useMemo} from "react";

import App from "@mapsight/ui/components/app";
import Instance from "@mapsight/ui/components/instance";
import createDefaultPlugins from "@mapsight/ui/plugins/browser-defaults";

import {examplesStyle} from "../../shared/styles.ts";

// Leave space for the outermost symbols on phone screens.
export function initialZoom(level: number) {
	return typeof window !== "undefined" && window.innerWidth < 540
		? level - 0.8
		: level;
}

type Props = {
	config: ComponentProps<typeof Instance>["baseMapsightConfig"];
	children?: ReactNode;
};

export function VectorMap({config, children}: Props) {
	const options = useMemo(
		() => ({
			lang: "en",
			plugins: createDefaultPlugins(),
			components: {MapOverlayTopRight: () => null},
			uiState: {
				map: {show: true},
				searchInMap: false,
				pageTitle: {show: false},
			},
		}),
		[],
	);

	return (
		<Instance
			baseMapsightConfig={config}
			styleFunction={examplesStyle}
			createOptions={options}
		>
			<div className="flex h-full flex-col">
				{children}
				<div className="min-h-0 flex-1 [container-type:size] [--ms3-map-max-height-default:calc(100cqh_-_2px)]">
					<App />
				</div>
			</div>
		</Instance>
	);
}
