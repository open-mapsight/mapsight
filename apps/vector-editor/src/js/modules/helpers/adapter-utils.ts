import type * as geojson from "geojson";

import type {FeatureSourceData} from "@mapsight/core/lib/feature-sources/types";
import type {Feature} from "@mapsight/core/types";

export function getQueryStringParameter(uri: string, key: string) {
	const re = new RegExp(`(?:^|[?&])${key}=(.*?)(?:&|$)`, "i");
	const match = re.exec(uri);
	return match && match[1];
}

export function getSafeOpenerDocument(
	win: Pick<Window, "opener"> | null | undefined = typeof window !==
	"undefined"
		? window
		: undefined,
): Document | undefined {
	try {
		const opener = win?.opener as
			| (Pick<Window, "closed"> & {document?: Document | null})
			| null
			| undefined;
		if (!opener || opener.closed) {
			return undefined;
		}
		return opener.document ?? undefined;
	} catch {
		return undefined;
	}
}

export function isOpenerClosed(
	win: Pick<Window, "opener"> | null | undefined = typeof window !==
	"undefined"
		? window
		: undefined,
): boolean {
	try {
		const opener = win?.opener as Pick<Window, "closed"> | null | undefined;
		return Boolean(opener?.closed);
	} catch {
		return false;
	}
}

export function queryRemoteElement(
	remoteDocument: Document | undefined,
	selector: string,
): Element | null {
	try {
		return remoteDocument?.querySelector(selector) ?? null;
	} catch {
		return null;
	}
}

export function isBoundOpenerDocumentActive(
	boundDocument: Document,
	boundElement?: Element | null,
	win: Pick<Window, "opener"> | null | undefined = typeof window !==
	"undefined"
		? window
		: undefined,
): boolean {
	const currentOpenerDocument = getSafeOpenerDocument(win);
	if (!currentOpenerDocument || currentOpenerDocument !== boundDocument) {
		return false;
	}

	try {
		const opener = win?.opener as Window | null | undefined;
		if (
			boundDocument.defaultView &&
			opener &&
			boundDocument.defaultView !== opener
		) {
			return false;
		}

		if (boundElement && boundElement.isConnected === false) {
			return false;
		}
	} catch {
		return false;
	}

	return true;
}

export function writeRemoteElement(
	element: Element | null | undefined,
	data: string,
	attributeName = "value",
) {
	try {
		if (element && data) {
			if ("value" in element) {
				(element as HTMLInputElement).value = data;
			} else {
				element.setAttribute(attributeName, data);
			}
		}
	} catch {
		// Ignore cross-origin or detached document write errors.
	}
}

export function readRemoteData(
	remoteDocument: Document | undefined,
	selector: string,
	attributeName = "value",
) {
	try {
		const element = remoteDocument?.querySelector(selector);
		return (
			element &&
			(attributeName === "value"
				? (element as HTMLInputElement).value
				: element.getAttribute(attributeName))
		);
	} catch {
		return undefined;
	}
}

type Data = geojson.Feature | geojson.FeatureCollection | geojson.Geometry;

export function readRemoteDataGeoJson(
	remoteDocument: Document,
	selector: string,
	attributeName = "value",
): FeatureSourceData | undefined {
	try {
		const jsonString = readRemoteData(
			remoteDocument,
			selector,
			attributeName,
		);
		let json = (jsonString ? JSON.parse(jsonString) : undefined) as
			Data | undefined;

		// normalize type to feature collection
		json = json || {type: "FeatureCollection", features: []};
		if (json.type === "Feature") {
			json = {type: "FeatureCollection", features: [json]};
		} else if (json.type !== "FeatureCollection") {
			const feature: geojson.Feature = {
				type: "Feature",
				geometry: json,
				properties: {},
			};
			json = {type: "FeatureCollection", features: [feature]};
		}

		let i = 0;
		// unpack geometry collections and ensure unique ids per feature
		const features = json.features
			.flatMap((feature) => {
				if (!feature.geometry) {
					return [];
				}
				if (feature.geometry.type === "GeometryCollection") {
					return feature.geometry.geometries;
				} else {
					return feature.geometry;
				}
			})
			.map((geometry): Feature => ({
				type: "Feature",
				id: String(i++),
				geometry,
				properties: {},
			}));

		return {features};
	} catch (_e) {
		return undefined;
	}
}

export function writeRemoteData(
	remoteDocument: Document,
	selector: string,
	data: string,
	attributeName = "value",
) {
	try {
		const element = remoteDocument.querySelector(selector);
		if (element && data) {
			if ("value" in element) {
				element.value = data;
			} else {
				element.setAttribute(attributeName, data);
			}
		}
	} catch {
		// Ignore cross-origin or detached document write errors.
	}
}
