import type {AnyAction, Reducer} from "@reduxjs/toolkit";
import merge from "lodash/merge";

const mergeReducer: Reducer = <
	T extends Array<unknown> | Record<string | number | symbol, unknown>,
>(
	state: T,
	action: AnyAction,
): T => {
	const result: T = (Array.isArray(state) ? [] : {}) as T;

	merge(result, state, action.value);

	return result;
};

export default mergeReducer;
