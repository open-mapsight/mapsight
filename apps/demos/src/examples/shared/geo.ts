import {fromLonLat, transformExtent} from "ol/proj";

import {mapView, mapViewCenter, mapViewExtent} from "@mapsight/ui/config";
import {
	metaData,
	metaDataWithAttributionHtml,
	osm,
} from "@mapsight/ui/config/map/layers";

import type {Feature} from "@mapsight/core/types";

import {osmTileUrl} from "../../osm-tile-url.ts";

/** Central Braunschweig coordinates [lon, lat] used across fictional demo datasets. */
export const BS_LON_LAT: readonly [number, number] = [10.5268, 52.2689];
export const BS_CENTER_3857 = fromLonLat([BS_LON_LAT[0], BS_LON_LAT[1]]) as [
	number,
	number,
];

/** Default Braunschweig bounding box in WGS84 [minLon, minLat, maxLon, maxLat]. */
export const BS_BBOX_4326: readonly [number, number, number, number] = [
	10.42, 52.21, 10.64, 52.33,
];

export function lonLatTo3857(lon: number, lat: number): [number, number] {
	return fromLonLat([lon, lat]) as [number, number];
}

export function bbox4326To3857(
	bbox: readonly [number, number, number, number],
): [number, number, number, number] {
	return transformExtent(
		[bbox[0], bbox[1], bbox[2], bbox[3]],
		"EPSG:4326",
		"EPSG:3857",
	) as [number, number, number, number];
}

export function bsView(
	zoom = 13,
	minZoom = 10,
	maxZoom = 19,
	centerLonLat: readonly [number, number] = BS_LON_LAT,
) {
	const [cx, cy] = lonLatTo3857(centerLonLat[0], centerLonLat[1]);
	const [minX, minY, maxX, maxY] = bbox4326To3857(BS_BBOX_4326);
	return mapView(
		mapViewCenter(cx, cy),
		mapViewExtent(minX, minY, maxX, maxY),
		zoom,
		minZoom,
		maxZoom,
	);
}

export function baseOsmLayer(title = "OpenStreetMap", visible = true) {
	return osm(
		osmTileUrl,
		visible,
		metaDataWithAttributionHtml(
			metaData(
				title,
				"© OpenStreetMap contributors",
				true,
				false,
				true,
				"Basemap",
			),
			'© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors',
		),
	);
}

export interface SimpleGeoJsonFeature extends Feature {
	properties: Record<string, unknown>;
	when?: {start?: string; end?: string};
}

export interface SimpleFeatureCollection {
	type: "FeatureCollection";
	features: SimpleGeoJsonFeature[];
}

export function pt(
	id: string,
	lon: number,
	lat: number,
	properties: Record<string, unknown>,
	when?: {start?: string; end?: string},
): SimpleGeoJsonFeature {
	return {
		type: "Feature",
		id,
		geometry: {type: "Point", coordinates: [lon, lat]},
		properties,
		...(when ? {when} : {}),
	};
}

export function line(
	id: string,
	coordinates: [number, number][],
	properties: Record<string, unknown>,
	when?: {start?: string; end?: string},
): SimpleGeoJsonFeature {
	return {
		type: "Feature",
		id,
		geometry: {type: "LineString", coordinates},
		properties,
		...(when ? {when} : {}),
	};
}

export function poly(
	id: string,
	rings: [number, number][][],
	properties: Record<string, unknown>,
	when?: {start?: string; end?: string},
): SimpleGeoJsonFeature {
	return {
		type: "Feature",
		id,
		geometry: {type: "Polygon", coordinates: rings},
		properties,
		...(when ? {when} : {}),
	};
}

export function fc(features: SimpleGeoJsonFeature[]): SimpleFeatureCollection {
	return {type: "FeatureCollection", features};
}

/**
 * Encodes any JSON payload as a self-contained data URL so `xhrJson(...)`
 * demos load reliably offline and in static builds without external servers.
 */
export function jsonDataUrl(payload: unknown): string {
	return `data:application/json;charset=utf-8,${encodeURIComponent(JSON.stringify(payload))}`;
}

/**
 * Encodes an HTML fragment as a data URL for lazy `detailsUrl` demos.
 */
export function htmlDataUrl(html: string): string {
	return `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
}
