import {useMemo} from "react";
import {useStore} from "react-redux";

import type {FlatStyleLike, StyleVariables} from "ol/style/flat";

import {set} from "@mapsight/core/lib/base/actions";
import {
	animate,
	fitMapViewToLayerSourceExtent,
	setLayerStyle,
	setViewRotation,
} from "@mapsight/core/lib/map/actions";
import type {LayerStyleState, MapState} from "@mapsight/core/lib/map/types";
import type {State} from "@mapsight/core/types";

import {MAP} from "../config/constants/controllers";

/** Options that can be changed on a running layer. */
export type MutableLayerOptions = {
	opacity: number;
	zIndex: number;
	visible: boolean;
	styleVariables: StyleVariables;
	webglStyle: FlatStyleLike;
};

/**
 * Stable callbacks for the map in the nearest Instance. Pass a union of
 * layer ids, e.g. useMapActions<keyof typeof layers>(), to check ids too.
 * Layer operations ignore missing layers, including ones removed after render.
 */
export default function useMapActions<LayerId extends string = string>(
	mapControllerName: string = MAP,
) {
	const store = useStore<State>();
	return useMemo(() => {
		function hasLayer(id: LayerId) {
			const map = store.getState()[mapControllerName] as
				MapState | undefined;
			return (
				map?.layers && Object.hasOwn(map.layers, id) && map.layers[id]
			);
		}

		return {
			/** Animate in view coordinates, or fit a geometry or extent. */
			animate: (options: Parameters<typeof animate>[1]) => {
				store.dispatch(animate(mapControllerName, options));
			},
			setRotation: (radians: number) => {
				store.dispatch(setViewRotation(mapControllerName, radians));
			},
			fitLayer: (
				id: LayerId,
				options?: Parameters<typeof fitMapViewToLayerSourceExtent>[2],
			) => {
				if (hasLayer(id))
					store.dispatch(
						fitMapViewToLayerSourceExtent(
							mapControllerName,
							id,
							options,
						),
					);
			},
			setLayerStyle: (id: LayerId, style: LayerStyleState) => {
				if (hasLayer(id))
					store.dispatch(setLayerStyle(mapControllerName, id, style));
			},
			setLayerOption: <K extends keyof MutableLayerOptions>(
				id: LayerId,
				key: K,
				value: MutableLayerOptions[K],
			) => {
				if (hasLayer(id))
					store.dispatch(
						set(
							[mapControllerName, "layers", id, "options", key],
							value,
						),
					);
			},
		};
	}, [store, mapControllerName]);
}
