import {useStore} from "react-redux";

import {MapController} from "@mapsight/core/lib/map/controller";
import type {EnhancedStore} from "@mapsight/core/types";

import {MAP} from "../config/constants/controllers";

/** Resolve the map in a plugin's store, for example in afterCreate. */
export function getMapController(
	store: Pick<EnhancedStore, "getController"> | undefined,
	controllerName: string = MAP,
): MapController | undefined {
	// A plain Redux store (a panel rendered without a map) has no controllers.
	const controller = store?.getController?.(controllerName);
	return controller instanceof MapController ? controller : undefined;
}

/** Access the controller for imperative operations such as exporting its canvas. */
export default function useMapController(controllerName: string = MAP) {
	return getMapController(useStore() as EnhancedStore, controllerName);
}
