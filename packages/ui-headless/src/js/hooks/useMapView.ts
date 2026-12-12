import {useSelector} from "react-redux";

import {viewStateSelector} from "@mapsight/core/lib/map/state-selectors";
import type {MapState, MapViewState} from "@mapsight/core/lib/map/types";
import type {State} from "@mapsight/core/types";

import {MAP} from "../config/constants/controllers";

/**
 * Subscribes to the raw view state of a map (`center`, `zoom`, `resolution`,
 * `rotation`). `undefined` until the map has view state.
 *
 * @param mapControllerName Map controller name. @default `"map"`
 */
function useMapView(mapControllerName: string = MAP): MapViewState | undefined {
	return useSelector((state: State) => {
		const mapState = state[mapControllerName] as MapState | undefined;
		return mapState && viewStateSelector(mapState);
	});
}

export default useMapView;
