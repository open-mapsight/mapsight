import type {MouseEvent} from "react";
import {Fragment, memo, useCallback, useEffect, useState} from "react";
import {useDispatch, useSelector} from "react-redux";

import {useTranslate} from "@mapsight/ui-headless/runtime/react";
import proj4 from "proj4";

import {hasGeolocationSupport} from "@mapsight/core/lib/helpers";
import {animate} from "@mapsight/core/lib/map/actions";
import {getGeolocation} from "@mapsight/core/lib/user-geolocation/actions";
import {createUserGeolocationSelector} from "@mapsight/core/lib/user-geolocation/selectors";

import * as c from "../../config/constants/controllers";
import {announceStatus} from "../../helpers/announce-status";
import {geolocationErrorMessage} from "../../helpers/geolocation-error-message";
import modClasses from "../../helpers/mod-classes";
import type {MapsightUiStore} from "../../types";
import AsyncStatusIndicator from "../async-status/AsyncStatusIndicator";
import CloseOverlayButton from "../close-overlay-button";

const geoLocSelector = createUserGeolocationSelector(c.USER_GEOLOCATION);

const UserGeoLocationButton = memo(function UserGeoLocationButton({
	additionalClasses = "",
}: {
	additionalClasses?: string;
}) {
	const translate = useTranslate();
	const dispatch = useDispatch<MapsightUiStore["dispatch"]>();
	const {longitude, latitude, error, isEnabled, isRequesting} =
		useSelector(geoLocSelector);
	const [moveToGeoLoc, setMoveToGeoLoc] = useState(false);
	const [awaitingResult, setAwaitingResult] = useState(false);
	const [showError, setShowError] = useState(false);
	const [showButton, setShowButton] = useState(true);

	useEffect(() => {
		setShowButton(hasGeolocationSupport);
	}, []);

	useEffect(() => {
		if (moveToGeoLoc && longitude && latitude) {
			// move only once per click
			setMoveToGeoLoc(false);
			dispatch(
				animate(c.MAP, {
					center: proj4("WGS84", "EPSG:3857", [longitude, latitude]),
					duration: 500,
				}),
			);
		}
	}, [dispatch, longitude, latitude, moveToGeoLoc]);

	useEffect(() => {
		if (isRequesting) {
			announceStatus(translate("ui.user-geo-location-button.requesting"));
		} else if (error) {
			announceStatus(geolocationErrorMessage(error, translate));
		}
	}, [isRequesting, error, translate]);

	// Show the reason only for a request started with this button. Background
	// requests still switch the icon and are announced above.
	useEffect(() => {
		if (awaitingResult && !isRequesting) {
			setAwaitingResult(false);
			setShowError(!!error);
		}
	}, [awaitingResult, isRequesting, error]);

	const onClick = useCallback(
		function onClick(e: MouseEvent<HTMLButtonElement>) {
			e.stopPropagation();
			setMoveToGeoLoc(true);
			setAwaitingResult(true);
			setShowError(false);
			dispatch(getGeolocation());
		},
		[dispatch],
	);

	const dismissError = useCallback(() => setShowError(false), []);

	if (!showButton) {
		return null;
	}

	return (
		<div className="ms3-map-overlay__button-row">
			{showError && error ? (
				<div className="ms3-map-overlay__button-notice">
					{/* Visual only: the effect above already announces the reason. */}
					<AsyncStatusIndicator
						phase="error"
						variant="overlay"
						aria-live="off"
						error={
							<Fragment>
								<span className="ms3-async-status__message">
									{geolocationErrorMessage(error, translate)}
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
						"geo-location--requesting": !!isRequesting,
						"geo-location--error": !!error,
					}) +
					" " +
					additionalClasses
				}
				onClick={onClick}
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
