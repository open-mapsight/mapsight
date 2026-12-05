import App from "@mapsight/ui/components/app";
import SpatialNavigationControl from "@mapsight/ui/components/spatial-navigation";

import {
	STOPS_ID,
	baseMapsightConfig,
	createOptions,
	styleFunction,
} from "../../spatial-navigation/config.ts";
import {RotationToggle} from "../../spatial-navigation/rotation-toggle.tsx";
import {UiDemoShell} from "./ui-demo-shell.tsx";

/**
 * Offline scenario for "Explore by direction": six fictional stops (two of
 * them stacked on one coordinate), a category filter in the tag switcher and
 * a rotation toggle. No remote tiles, fonts or data are requested.
 */
export function SpatialNavigationPage() {
	return (
		<UiDemoShell
			baseMapsightConfig={baseMapsightConfig}
			createOptions={createOptions}
			styleFunction={styleFunction}
			mergeDefaultPlugins={false}
		>
			<div className="spatial-nav-demo">
				<div className="spatial-nav-demo__controls">
					<SpatialNavigationControl layerId={STOPS_ID} />
					<RotationToggle />
				</div>
				<App />
			</div>
		</UiDemoShell>
	);
}
