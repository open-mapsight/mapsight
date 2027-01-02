import {
	ERROR_NO_GEOLOCATION_SUPPORT,
	ERROR_PERMISSION_DENIED,
	ERROR_TIMEOUT,
	ERROR_UNAVAILABLE,
} from "@mapsight/core/lib/user-geolocation/actions";

import {translate} from "./i18n";

const MESSAGE_KEYS: Record<string, string> = {
	[ERROR_PERMISSION_DENIED]: "ui.user-geolocation.error.permissionDenied",
	[ERROR_UNAVAILABLE]: "ui.user-geolocation.error.unavailable",
	[ERROR_TIMEOUT]: "ui.user-geolocation.error.timeout",
	[ERROR_NO_GEOLOCATION_SUPPORT]: "ui.user-geolocation.error.unsupported",
};

/**
 * User-facing reason for a failed geolocation request. The controller stores
 * `true` when the failure carries no code, so anything unknown falls back to
 * the generic button error.
 */
export function geolocationErrorMessage(
	error: unknown,
	translateFn: (key: string) => string = translate,
): string {
	const key =
		typeof error === "string" && Object.hasOwn(MESSAGE_KEYS, error)
			? MESSAGE_KEYS[error]
			: undefined;

	return translateFn(key ?? "ui.user-geo-location-button.error");
}
