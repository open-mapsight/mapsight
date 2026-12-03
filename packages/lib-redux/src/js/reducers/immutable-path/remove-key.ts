import type {AnyAction, Reducer} from "@reduxjs/toolkit";

import createImmutablePathReducer from "../../create-immutable-path-reducer";
import removeKey from "../immutable/remove-key";

const reduceParent = createImmutablePathReducer(removeKey);

/**
 * Whether every segment of `path` is an own property of its ancestor. Inherited
 * segments such as `__proto__` or `constructor` would otherwise resolve to
 * prototype objects outside of the state.
 */
function hasOwnPath(state: unknown, path: Array<string | number>) {
	let value = state;
	for (const segment of path) {
		if (
			value === null ||
			typeof value !== "object" ||
			!Object.hasOwn(value, segment)
		) {
			return false;
		}
		value = (value as Record<string | number, unknown>)[segment];
	}
	return true;
}

/**
 * Deletes the key at the last segment of `action.path` from its parent object.
 * Parents along the path get new references, siblings keep theirs. The state
 * stays unchanged (same reference) when the parent or the key does not exist
 * as an own property along the path.
 */
const removeKeyPathReducer: Reducer = <T>(state: T, action: AnyAction): T => {
	const path = action.path as Array<string | number> | undefined;

	if (!path?.length) {
		return state;
	}

	const parentPath = path.slice(0, -1);
	if (!hasOwnPath(state, parentPath)) {
		return state;
	}

	return reduceParent(state, {
		...action,
		path: parentPath,
		key: path[path.length - 1],
	}) as T;
};

export default removeKeyPathReducer;
