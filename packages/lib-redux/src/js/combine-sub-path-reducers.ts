import type {AnyAction, Reducer} from "@reduxjs/toolkit";
import {combineReducers} from "@reduxjs/toolkit";

import cloneAction from "./clone-action";

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null;
}

type SubPathReducer = {
	bivarianceHack(state: never, action: AnyAction): unknown;
}["bivarianceHack"];

type StateFromReducerMap<R extends Record<string, SubPathReducer>> = {
	[K in keyof R]: ReturnType<R[K]>;
};

/**
 * Combines the given reducers, so they only get actions without a path or
 * a path matching the map key.
 *
 * @param reducerMap a map of reducers and their keys representing their part of the store
 * @param pathKey key of the action parameter that contains the path array
 * @returns combined reducer
 */
export default function combineSubPathReducers<
	R extends Record<string, SubPathReducer>,
>(
	reducerMap: R,
	pathKey = "path",
): Reducer<StateFromReducerMap<R>, AnyAction, Partial<StateFromReducerMap<R>>> {
	const reducerEntries = Object.entries(reducerMap).map(([name, reducer]) => {
		const subReducer = reducer as Reducer<unknown, AnyAction>;
		const wrapperReducer: Reducer<unknown, AnyAction> = (state, action) => {
			if (isRecord(action.meta)) {
				const path = action.meta[pathKey];

				if (Array.isArray(path) && path.length) {
					if (path[0] !== name) {
						return state;
					}

					const controllerAction = cloneAction(action);
					controllerAction[pathKey] = path.slice(1);

					return subReducer(state, controllerAction);
				}
			}

			return subReducer(state, action);
		};

		return [name, wrapperReducer] as const;
	});

	return combineReducers(
		Object.fromEntries(reducerEntries),
	) as unknown as Reducer<
		StateFromReducerMap<R>,
		AnyAction,
		Partial<StateFromReducerMap<R>>
	>;
}
