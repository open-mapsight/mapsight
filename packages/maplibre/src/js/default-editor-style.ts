import type {SourceLayer} from "./layers";

export function defaultEditorLayers(source: string): SourceLayer[] {
	return [
		{
			type: "fill",
			id: source + ":area",
			source,
			filter: ["==", ["geometry-type"], "Polygon"],
			paint: {"fill-color": "#2663db", "fill-opacity": 0.18},
		},
		{
			type: "line",
			id: source + ":edge",
			source,
			filter: ["!=", ["geometry-type"], "Point"],
			paint: {"line-color": "#2663db", "line-width": 3},
		},
		{
			type: "circle",
			id: source + ":handle",
			source,
			// Circle layers draw every vertex of lines and polygons, so limit
			// handles to points. Translated point previews have no handle id.
			filter: ["==", ["geometry-type"], "Point"],
			paint: {
				"circle-color": [
					"case",
					["==", ["get", "active"], true],
					"#fda629",
					"#fff",
				],
				"circle-radius": [
					"case",
					["==", ["get", "kind"], "midpoint"],
					5,
					8,
				],
				"circle-stroke-width": 2,
				"circle-stroke-color": "#174679",
			},
		},
	];
}
