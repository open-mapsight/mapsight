import {useEffect, useMemo} from "react";

import GeoJSON from "ol/format/GeoJSON";
import {getLength} from "ol/sphere";

import {
	useDocumentLanguage,
	useTranslate,
} from "@mapsight/ui-headless/runtime/react";
import type {Feature} from "geojson";

import {announceStatus} from "../../helpers/announce-status";
import {getDocumentLanguage} from "../../helpers/i18n";

const geoJsonFormat = new GeoJSON();
export function formatLength(
	length: number,
	language: string = getDocumentLanguage(),
) {
	const isKilometer = length > 1000;
	const format = new Intl.NumberFormat(language, {
		style: "unit",
		maximumFractionDigits: 2,
		unit: isKilometer ? "kilometer" : "meter",
	});
	return format.format(isKilometer ? length / 1000 : length);
}

function MeasureDistanceInfo({feature}: {feature?: Partial<Feature> | null}) {
	const translate = useTranslate();
	const language = useDocumentLanguage();
	const fGeo = feature?.geometry;
	const geometry = useMemo(() => {
		if (fGeo?.type !== "LineString") {
			return null;
		}

		return geoJsonFormat.readGeometry(fGeo, {
			featureProjection: "EPSG:3857",
			dataProjection: "EPSG:4326",
		});
	}, [fGeo]);

	const formattedValue = geometry
		? formatLength(getLength(geometry), language)
		: null;
	useEffect(() => {
		if (formattedValue) {
			announceStatus(
				`${translate("ui.measure-distance.measurement")}: ${formattedValue}`,
			);
		}
	}, [formattedValue, fGeo, translate]);

	if (!geometry) {
		return null;
	}

	return <MeasurementOutput value={formattedValue} />;
}

/** Labelled distance output, laid out like the share tool's labelled link. */
export function MeasurementOutput({value}: {value: string | null}) {
	const translate = useTranslate();
	return (
		<p className="ms3-measure-distance ms3-tool-overlay__output">
			<span className="ms3-tool-overlay__output-label">
				{translate("ui.measure-distance.measurement")}
			</span>{" "}
			<span className="ms3-tool-overlay__output-value">{value}</span>
		</p>
	);
}

export default MeasureDistanceInfo;
