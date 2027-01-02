// FIXME: use es once default export is fixed in @mapsight/lib-redux
import type {AnyAction, StoreEnhancer} from "@reduxjs/toolkit";
import {applyMiddleware, isAction} from "@reduxjs/toolkit";

import flattenActions from "@mapsight/lib-redux/flatten-actions";

import {isNonNullable} from "./non-nullable";

type Result = {
	handler: null | ((action: AnyAction) => void);
	enhancer: StoreEnhancer<{dispatch: unknown}>;
};

// TODO: This is a candidate for lib-redux
export default function createActionWatcher(): Result {
	const context: Partial<Result> = {
		handler: null,
	};

	context.enhancer = applyMiddleware(
		(_store) => (nextMiddleware) => (action: unknown) => {
			const result = nextMiddleware(action);

			if (isNonNullable(context.handler) && isAction(action)) {
				const {handler} = context;
				flattenActions(action).map((singleAction) =>
					handler(singleAction),
				);
			}

			return result;
		},
	);

	return context as Result;
}
