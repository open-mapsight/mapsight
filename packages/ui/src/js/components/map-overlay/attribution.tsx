import type {PropsWithChildren} from "react";
import {useSelector} from "react-redux";

import type {MapState} from "@mapsight/core/lib/map/state";
import {visibleLayerAttributionPartsSelector} from "@mapsight/core/lib/map/state-selectors";
import type {State} from "@mapsight/core/types";

import {MAP} from "../../config/constants/controllers";
import PictogramAttributionLine from "../citations/pictogram-attribution-line";
import {usePictogramAttributions} from "../citations/use-pictogram-attributions";
import AttributionEntries from "./attribution-entries";

function selectVisibleLayerAttributionParts(state: State) {
	return visibleLayerAttributionPartsSelector(state[MAP] as MapState);
}

function Attribution({children}: PropsWithChildren) {
	const attributions = useSelector(selectVisibleLayerAttributionParts);
	const pictogramAttributions = usePictogramAttributions();

	return (
		<AttributionEntries
			attributions={attributions}
			extraEntries={pictogramAttributions.map((license) => (
				<PictogramAttributionLine
					key={license.source}
					license={license}
				/>
			))}
		>
			{children}
		</AttributionEntries>
	);
}

export default Attribution;
