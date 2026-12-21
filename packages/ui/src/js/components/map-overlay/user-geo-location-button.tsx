import type {MouseEvent} from "react";
import {
	Fragment,
	memo,
	useCallback,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import {useSelector, useStore} from "react-redux";

import {lonLatToWebMercator} from "@mapsight/ui-headless/helpers/geo";
import {useTranslate} from "@mapsight/ui-headless/runtime/react";

import {hasGeolocationSupport} from "@mapsight/core/lib/helpers";
import {animate} from "@mapsight/core/lib/map/actions";
import type {
	GeolocationResult,
	UserGeolocationError,
} from "@mapsight/core/lib/user-geolocation/actions";
import {getGeolocation} from "@mapsight/core/lib/user-geolocation/actions";
import {createUserGeolocationSelector} from "@mapsight/core/lib/user-geolocation/selectors";

import * as c from "../../config/constants/controllers";
import {announceStatus} from "../../helpers/announce-status";
import {geolocationErrorMessage} from "../../helpers/geolocation-error-message";
import modClasses from "../../helpers/mod-classes";
import type {MapsightUiStore} from "../../types";
import AsyncStatusIndicator from "../async-status/AsyncStatusIndicator";
import CloseOverlayButton from "../close-overlay-button";

type ButtonRequest = {timer?: number};

const RETRY_AFTER_MS = 10_000;
const useUiStore = useStore.withTypes<MapsightUiStore>();
const geoLocSelector = createUserGeolocationSelector(c.USER_GEOLOCATION);

const UserGeoLocationButton = memo(function UserGeoLocationButton({
	additionalClasses = "",
	onLocate,
	positionOptions,
}: {
	additionalClasses?: string;
	/** Handle a successful button request in WGS84 instead of centering the map. */
	onLocate?: (position: {longitude: number; latitude: number}) => void;
	/** Options passed to the browser's getCurrentPosition. */
	positionOptions?: PositionOptions;
}) {
	const translate = useTranslate();
	const store = useUiStore();
	const location = useSelector(geoLocSelector);
	const {error, isEnabled, isRequesting} = location;
	const latestOnLocate = useRef(onLocate);
	const request = useRef<ButtonRequest | null>(null);
	const [phase, setPhase] = useState<"pending" | "retryable">();
	const [notice, setNotice] = useState<{
		error: UserGeolocationError;
		locationAtFailure: typeof location;
	}>();
	const buttonError = notice?.error;
	const [showButton, setShowButton] = useState(true);

	useLayoutEffect(() => {
		latestOnLocate.current = onLocate;
	}, [onLocate]);

	useEffect(() => {
		setShowButton(hasGeolocationSupport);
		return () => {
			window.clearTimeout(request.current?.timer);
			request.current = null;
		};
	}, []);

	// Keep background announcements, but don't lose a click failure if a
	// concurrent success clears the store error in the same render.
	const requesting =
		!buttonError && (phase ? phase === "pending" : isRequesting);
	const statusError =
		buttonError ?? (phase || isRequesting ? undefined : error);
	useEffect(() => {
		if (requesting) {
			announceStatus(translate("ui.user-geo-location-button.requesting"));
		} else if (statusError) {
			announceStatus(geolocationErrorMessage(statusError, translate));
		}
	}, [requesting, statusError, translate]);

	useEffect(() => {
		// An older click can fail after a newer request has already succeeded.
		// Only a completion after the failure should clear its notice.
		if (notice && !isRequesting && location !== notice.locationAtFailure) {
			setNotice(undefined);
		}
	}, [notice, location, isRequesting]);

	function onClick(e: MouseEvent<HTMLButtonElement>) {
		e.stopPropagation();
		if (request.current?.timer !== undefined) {
			return;
		}

		// Permission prompts can outlive the browser timeout. Allow another
		// click without discarding a slow response until it is superseded.
		const current: ButtonRequest = {};
		current.timer = window.setTimeout(() => {
			delete current.timer;
			setPhase("retryable");
		}, RETRY_AFTER_MS);
		request.current = current;
		setPhase("pending");
		setNotice(undefined);

		function onResult(result: GeolocationResult) {
			if (request.current !== current) {
				return;
			}
			window.clearTimeout(current.timer);
			request.current = null;
			setPhase(undefined);
			if ("error" in result) {
				setNotice({
					error: result.error,
					locationAtFailure: geoLocSelector(store.getState()),
				});
			} else if (latestOnLocate.current) {
				latestOnLocate.current(result);
			} else {
				store.dispatch(
					animate(c.MAP, {
						center: lonLatToWebMercator(
							result.longitude,
							result.latitude,
						),
						duration: 500,
					}),
				);
			}
		}

		store.dispatch(getGeolocation(positionOptions, onResult));
	}

	const dismissError = useCallback(() => setNotice(undefined), []);

	if (!showButton) {
		return null;
	}

	return (
		<div className="ms3-map-overlay__button-row">
			{buttonError ? (
				<div className="ms3-map-overlay__button-notice">
					{/* Visual only: the effect above already announces the reason. */}
					<AsyncStatusIndicator
						phase="error"
						variant="overlay"
						aria-live="off"
						error={
							<Fragment>
								<span className="ms3-async-status__message">
									{geolocationErrorMessage(
										buttonError,
										translate,
									)}
								</span>
								<CloseOverlayButton onClose={dismissError} />
							</Fragment>
						}
					/>
				</div>
			) : null}
			<button
				type="button"
				className={
					modClasses("ms3-map-overlay__button", {
						"with-icon": true,
						"geo-location": true,
						"geo-location--active": !!isEnabled,
						"geo-location--inactive": !isEnabled,
						"geo-location--requesting": !!requesting,
						"geo-location--error": !!statusError,
					}) +
					" " +
					additionalClasses
				}
				onClick={onClick}
				aria-busy={phase === "pending" || undefined}
				aria-disabled={phase === "pending" || undefined}
				aria-label={translate("ui.user-geo-location-button.ariaLabel")}
			>
				<span className="ms3-map-overlay__button__label">
					{translate("ui.user-geo-location-button.label")}
				</span>
			</button>
		</div>
	);
});
export default UserGeoLocationButton;
