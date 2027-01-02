import {expect, it} from "vitest";

import {lonLatToWebMercator, mapExtentFromFeature} from "./geo";
import {getGeoJsonFeatureBounds} from "./geojson-bounds";
import {
	type GeoJsonFeatureLike,
	getGeoJsonFeatureSortAnchor,
} from "./sort-features-by-distance";

it("uses the same 3D bbox for a list anchor and a map fit", () => {
	const feature: GeoJsonFeatureLike = {
		bbox: [-2, 1, 200, 8, 5, 400],
		geometry: {type: "Point", coordinates: [1, 1]},
	};
	expect(getGeoJsonFeatureBounds(feature)).toEqual([-2, 1, 8, 5]);
	expect(getGeoJsonFeatureSortAnchor(feature)).toEqual([3, 3]);
	expect(mapExtentFromFeature(feature)).toEqual([
		...lonLatToWebMercator(-2, 1),
		...lonLatToWebMercator(8, 5),
	]);
});

it("falls back to nested geometries and ignores invalid coordinates", () => {
	const feature = {
		bbox: [0, 0, Infinity, 0],
		geometry: {
			type: "GeometryCollection",
			geometries: [
				{type: "Point", coordinates: [-1, 4]},
				{
					type: "GeometryCollection",
					geometries: [
						{
							type: "LineString",
							coordinates: [
								[NaN, 0],
								[2, 1],
								[5, 7],
							],
						},
					],
				},
			],
		},
	};
	expect(getGeoJsonFeatureBounds(feature)).toEqual([-1, 1, 5, 7]);
	expect(getGeoJsonFeatureSortAnchor(feature)).toEqual([2, 4]);
	expect(getGeoJsonFeatureBounds({geometry: null})).toBeNull();
});
