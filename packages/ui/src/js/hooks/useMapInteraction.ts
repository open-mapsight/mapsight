import {useCallback, useMemo} from "react";
import {useSelector, useStore} from "react-redux";

import {setInteractionStatus} from "@mapsight/core/lib/map/actions";
import type {State} from "@mapsight/core/types";

import {MAP} from "../config/constants/controllers";

type Interaction = {options?: {active?: boolean}};

/** Toggle a configured interaction such as MouseWheelZoom or a drawing tool. */
export default function useMapInteraction(
	id: string,
	mapControllerName: string = MAP,
): readonly [active: boolean, setActive: (active: boolean) => void] {
	const store = useStore<State>();
	const interaction = useCallback(
		(state: State) => {
			const map = state[mapControllerName] as
				{interactions?: Record<string, Interaction>} | undefined;
			const items = map?.interactions;
			return items && Object.hasOwn(items, id) ? items[id] : undefined;
		},
		[mapControllerName, id],
	);

	const active = useSelector((state: State) => {
		const item = interaction(state);
		return !!item && item.options?.active !== false;
	});
	const setActive = useCallback(
		(value: boolean) => {
			if (interaction(store.getState()))
				store.dispatch(
					setInteractionStatus(mapControllerName, id, value),
				);
		},
		[store, interaction, mapControllerName, id],
	);
	return useMemo(() => [active, setActive] as const, [active, setActive]);
}
