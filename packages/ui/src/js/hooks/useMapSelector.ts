import {useSelector} from "react-redux";

import type {MapState} from "@mapsight/core/lib/map/types";
import type {State} from "@mapsight/core/types";

import {MAP} from "../config/constants/controllers";

/** Run a map selector in the current Instance. Returns undefined before the controller is available. */
export default function useMapSelector<T>(
	selector: (map: MapState) => T,
	mapControllerName: string = MAP,
): T | undefined {
	return useSelector((state: State) => {
		const map = state[mapControllerName] as MapState | undefined;
		return map && selector(map);
	});
}
