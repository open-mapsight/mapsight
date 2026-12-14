import type {RasterSourceSpecification} from "@maplibre/maplibre-gl-style-spec";

import type {LayerState} from "@mapsight/core/lib/map/state";

function expand(url: string): string[] {
	const match = /\{([a-z0-9])-([a-z0-9])\}/i.exec(url);
	if (!match?.[1] || !match[2]) return [url];
	const start = match[1].charCodeAt(0),
		end = match[2].charCodeAt(0);
	if (end < start || end - start > 25) return [url];
	return Array.from({length: end - start + 1}, (_, i) =>
		url.replace(match[0], String.fromCharCode(start + i)),
	);
}

function wms(url: string, params: unknown, size: number) {
	const entries: Record<string, string> = {
		SERVICE: "WMS",
		VERSION: "1.3.0",
		REQUEST: "GetMap",
		FORMAT: "image/png",
		TRANSPARENT: "TRUE",
		STYLES: "",
	};
	if (typeof params === "object" && params) {
		for (const [key, value] of Object.entries(params)) {
			if (value != null) entries[key.toUpperCase()] = String(value);
		}
	}
	delete entries.CRS;
	delete entries.SRS;
	delete entries.BBOX;
	entries[entries.VERSION?.startsWith("1.3") ? "CRS" : "SRS"] = "EPSG:3857";
	entries.WIDTH = entries.HEIGHT = String(size);
	const query = Object.entries(entries)
		.map(([k, v]) => encodeURIComponent(k) + "=" + encodeURIComponent(v))
		.join("&");
	return (
		url + (url.includes("?") ? "&" : "?") + query + "&BBOX={bbox-epsg-3857}"
	);
}

export function rasterSource(
	layer: LayerState,
): RasterSourceSpecification | undefined {
	const source = layer.options?.source;
	if (
		!source ||
		!["XYZSource", "OsmSource", "TileWMSSource", "TileJSONSource"].includes(
			source.type,
		)
	)
		return;
	const opts = source.options ?? {};
	const tileSize = typeof opts.tileSize === "number" ? opts.tileSize : 256;
	const attribution =
		layer.metaData?.dangerouslySetAttributionHtml ??
		layer.metaData?.attribution
			?.replaceAll("&", "&amp;")
			.replaceAll("<", "&lt;")
			.replaceAll(">", "&gt;") ??
		(source.type === "OsmSource"
			? "© OpenStreetMap contributors"
			: undefined);
	const result: RasterSourceSpecification = {type: "raster", tileSize};
	if (attribution) result.attribution = attribution;
	if (typeof opts.maxZoom === "number") result.maxzoom = opts.maxZoom;
	if (typeof opts.minZoom === "number") result.minzoom = opts.minZoom;
	if (source.type === "TileJSONSource")
		return typeof opts.url === "string"
			? {...result, url: opts.url}
			: undefined;
	const urls = Array.isArray(opts.urls)
		? opts.urls.filter((url): url is string => typeof url === "string")
		: typeof opts.url === "string"
			? [opts.url]
			: [];
	if (!urls.length) return;
	if (
		source.type === "TileWMSSource" &&
		opts.projection &&
		opts.projection !== "EPSG:3857"
	)
		return;
	const templates = urls.flatMap(expand);
	if (templates.some((url) => url.includes("{-y}")) || opts.scheme === "tms")
		result.scheme = "tms";
	result.tiles = templates.map((url) =>
		source.type === "TileWMSSource"
			? wms(url, opts.params, tileSize)
			: url.replaceAll("{-y}", "{y}"),
	);
	return result;
}
