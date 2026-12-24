import {viewSelector} from "@mapsight/core/lib/map/selectors";
import type {MapViewState} from "@mapsight/core/lib/map/types";

import {MAP} from "../config/constants/controllers";
import useMapSelector from "./useMapSelector";

/**
 * Subscribes to the view state of a map (`center`, `zoom`, `resolution`,
 * `rotation`). `undefined` until the map has view state.
 *
 * @param mapControllerName Map controller name. @default `"map"`
 */
function useMapView(mapControllerName: string = MAP): MapViewState | undefined {
	return useMapSelector(viewSelector, mapControllerName);
}

export default useMapView;
