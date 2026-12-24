import type {ChangeEvent, ReactElement} from "react";
import {memo, useCallback, useId} from "react";

import {useTranslate} from "@mapsight/ui-headless/runtime/react";
import type {
	MapsightUiPlace,
	MapsightUiPlaceGroup,
	MapsightUiPlacesData,
} from "@mapsight/ui-headless/types";

import {hasGeolocationSupport} from "@mapsight/core/lib/helpers";
import {STATUS_ERROR} from "@mapsight/core/lib/user-geolocation/selectors";

import {geolocationErrorMessage} from "../../helpers/geolocation-error-message";
import AsyncStatusIndicator from "../async-status/AsyncStatusIndicator";
import FilterToggleControl from "../filter-toggle-control/FilterToggleControl";
import StatusIndicator from "./status-indicator";

export type {MapsightUiPlace, MapsightUiPlaceGroup, MapsightUiPlacesData};

/**
 * Nested `<option>` / `<optgroup>` tree for place-based list sorting.
 */
export function renderPlaceOptions(
	places: MapsightUiPlacesData,
	keyPath: Array<string> = [],
): Array<ReactElement> {
	return Object.entries(places).map(([key, place]) => {
		const nextKeyPath = [...keyPath, key];
		const value = nextKeyPath.join(",");

		if ("type" in place && place.type === "group") {
			return (
				<optgroup label={place.title} key={value}>
					{renderPlaceOptions(place.entries, nextKeyPath)}
				</optgroup>
			);
		}

		return (
			<option value={value} key={value}>
				{place.title}
			</option>
		);
	});
}

/* NOTICE: using onChange instead of onBlur as the change occurs just below this input and should be clear */
function FeatureSorter({
	places,
	sorting,
	geolocationStatus,
	geolocationError,
	onChange,
	requestGeolocation,
}: {
	places: MapsightUiPlacesData;
	sorting: string | undefined;
	geolocationStatus: string | null;
	geolocationError?: unknown;
	onChange: (value: string) => void;
	requestGeolocation: () => void;
}) {
	const translate = useTranslate();
	const labelId = useId();
	const onSelectChange = useCallback(
		(e: ChangeEvent<HTMLSelectElement>) => {
			const newValue = e.target.value;

			if (newValue === "geolocation") {
				requestGeolocation();
			}

			onChange(newValue);
		},
		[onChange, requestGeolocation],
	);

	return (
		<FilterToggleControl
			className="ms3-features-sorting"
			buttonClassName="ms3-filter-button--icon-sort"
			buttonActiveClassName="ms3-filter-button--icon-sort-active"
			title={translate("ui.feature-list.sorting.announcements")}
		>
			<span id={labelId}>
				{translate("ui.feature-list.sorting.byDistance")}
			</span>

			<select
				aria-labelledby={labelId}
				value={sorting || ""}
				onChange={onSelectChange}
			>
				<option value="">
					{translate("ui.feature-list.sorting.choose")}
				</option>

				{hasGeolocationSupport && (
					<option value="geolocation">
						{translate("ui.feature-list.sorting.own")}
					</option>
				)}

				{renderPlaceOptions(places)}
			</select>

			<StatusIndicator status={geolocationStatus} />

			{sorting === "geolocation" && geolocationStatus === STATUS_ERROR ? (
				// Visual only: the map's location button announces it.
				<AsyncStatusIndicator
					phase="error"
					variant="inline"
					aria-live="off"
					message={geolocationErrorMessage(
						geolocationError,
						translate,
					)}
				/>
			) : null}
		</FilterToggleControl>
	);
}

export default memo(FeatureSorter);
