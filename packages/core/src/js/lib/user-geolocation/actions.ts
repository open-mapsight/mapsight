import {nanoid} from "@reduxjs/toolkit";

import type {ActionOrThunk, ThunkAction} from "@/types";

import {hasGeolocationSupport} from "../helpers";

export const ERROR_NO_GEOLOCATION_SUPPORT = "ERROR_NO_GEOLOCATION_SUPPORT";
export const ERROR_PERMISSION_DENIED = "ERROR_PERMISSION_DENIED"; // ~ PositionError.PERMISSION_DENIED
export const ERROR_UNAVAILABLE = "ERROR_UNAVAILABLE"; // ~ PositionError.POSITION_UNAVAILABLE
export const ERROR_TIMEOUT = "ERROR_TIMEOUT"; // ~ PositionError.TIMEOUT
export const ERROR_NOT_ACCURATE = "ERROR_NOT_ACCURATE";
export const ERROR_UNKNOWN = "ERROR_UNKNOWN";

export type UserGeolocationError =
	| typeof ERROR_NO_GEOLOCATION_SUPPORT
	| typeof ERROR_PERMISSION_DENIED
	| typeof ERROR_UNAVAILABLE
	| typeof ERROR_TIMEOUT
	| typeof ERROR_NOT_ACCURATE
	| typeof ERROR_UNKNOWN;

export const REQUEST_GEOLOCATION_SUCCESS = "REQUEST_GEOLOCATION_SUCCESS";

export function getGeolocationSuccess(
	latitude: number,
	longitude: number,
	accuracy: number,
) {
	return {
		type: REQUEST_GEOLOCATION_SUCCESS,
		latitude: latitude,
		longitude: longitude,
		accuracy: accuracy,
	};
}

export const REQUEST_GEOLOCATION_FAILURE = "REQUEST_GEOLOCATION_FAILURE";

export function getGeolocationFailure(error: string) {
	return {
		type: REQUEST_GEOLOCATION_FAILURE,
		error: error,
	};
}

export const REQUEST_GEOLOCATION = "REQUEST_GEOLOCATION";

/**
 * @param positionError position error from Geolocation API
 * @returns mapsight user geolocation error state
 */
function mapGeolocationPositionErrorToError(
	positionError: GeolocationPositionError,
) {
	switch (positionError.code) {
		case positionError.PERMISSION_DENIED:
			return ERROR_PERMISSION_DENIED;
		case positionError.POSITION_UNAVAILABLE:
			return ERROR_UNAVAILABLE;
		case positionError.TIMEOUT:
			return ERROR_TIMEOUT;
		default:
			return ERROR_UNKNOWN;
	}
}

export type GeolocationResult =
	{longitude: number; latitude: number} | {error: UserGeolocationError};

/**
 * Only the latest request updates shared state. Each onResult still receives
 * its own WGS84 position or error after the completion action is dispatched.
 */
export function getGeolocation(
	options?: PositionOptions,
	onResult?: (result: GeolocationResult) => void,
): ActionOrThunk {
	if (!hasGeolocationSupport) {
		const failure = getGeolocationFailure(ERROR_NO_GEOLOCATION_SUPPORT);
		if (!onResult) {
			return failure;
		}
		return (dispatch) => {
			dispatch(failure);
			onResult({error: ERROR_NO_GEOLOCATION_SUPPORT});
		};
	}

	const thunk: ThunkAction = (dispatch) => {
		const requestId = nanoid();
		dispatch({type: REQUEST_GEOLOCATION, requestId});

		let settled = false;
		function finish(result: GeolocationCoordinates | UserGeolocationError) {
			if (settled) {
				return;
			}
			settled = true;
			if (typeof result === "string") {
				dispatch({...getGeolocationFailure(result), requestId});
				onResult?.({error: result});
			} else {
				const {latitude, longitude, accuracy} = result;
				dispatch({
					...getGeolocationSuccess(latitude, longitude, accuracy),
					requestId,
				});
				onResult?.({latitude, longitude});
			}
		}

		try {
			// eslint-disable-next-line n/no-unsupported-features/node-builtins
			window.navigator.geolocation.getCurrentPosition(
				(position) => finish(position.coords),
				(error) => finish(mapGeolocationPositionErrorToError(error)),
				options,
			);
		} catch (error) {
			// A synchronous callback may itself throw, including in host code.
			if (settled) {
				throw error;
			}
			finish(ERROR_UNKNOWN);
		}
	};

	return thunk;
}
