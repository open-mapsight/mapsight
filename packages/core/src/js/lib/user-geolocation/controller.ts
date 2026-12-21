import {BaseController} from "@/lib/base/controller";
import {baseReducer} from "@/lib/base/reducer";
import type {Action, State} from "@/types";

import {
	REQUEST_GEOLOCATION,
	REQUEST_GEOLOCATION_FAILURE,
	REQUEST_GEOLOCATION_SUCCESS,
} from "./actions";

export class UserGeolocationController extends BaseController {
	override reduce(state: State = {}, action: Action) {
		switch (action.type) {
			case REQUEST_GEOLOCATION:
				return {
					...state,
					requestId: action.requestId as string | undefined,
					isRequesting: true,
					isEnabled: true,
				};

			case REQUEST_GEOLOCATION_SUCCESS:
			case REQUEST_GEOLOCATION_FAILURE: {
				// Manual, untagged completions retain their original behavior.
				const {requestId, ...previous} = state;
				if (
					action.requestId !== undefined &&
					action.requestId !== requestId
				) {
					return state;
				}
				if (action.type === REQUEST_GEOLOCATION_FAILURE) {
					return {
						...previous,
						error: action.error || true,
						isRequesting: false,
					};
				}
				return {
					...previous,
					error: null,
					isRequesting: false,
					latitude: action.latitude,
					longitude: action.longitude,
					accuracy: action.accuracy,
					lastUpdated: Date.now(),
				};
			}

			default:
				return baseReducer(state, action);
		}
	}
}
