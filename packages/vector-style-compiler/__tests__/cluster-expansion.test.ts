import {fileURLToPath} from "node:url";

import Feature from "ol/Feature";
import Polygon from "ol/geom/Polygon";

import * as sass from "sass";
import {expect, it} from "vitest";

import compile from "../src/js/index.ts";
import {loadStyleModule} from "./helpers/loadStyleModule.ts";

const trafficStyleScss = fileURLToPath(
	new URL("../../traffic-style/src/scss/", import.meta.url),
);

const scss = `
@use "variables" with (
	$MAPSIGHT_TRAFFIC_STYLE__CLUSTER_EXPANSION_FILL_COLOR: rgba(10, 20, 30, 0.4),
	$MAPSIGHT_TRAFFIC_STYLE__CLUSTER_EXPANSION_STROKE_COLOR: rgba(40, 50, 60, 0.8)
);
@use "global";
@use "features/cluster";
`;

it("fades the area of an opened cluster and keeps it below the features", async () => {
	const css = sass.compileString(scss, {
		loadPaths: [trafficStyleScss],
		logger: sass.Logger.silent,
	}).css;
	const style = await loadStyleModule(compile(css));
	const stylesFor = (properties: Record<string, unknown>) =>
		style(
			{style: "features", imagesUrl: ""},
			new Feature({
				geometry: new Polygon([
					[
						[0, 0],
						[1, 0],
						[1, 1],
						[0, 0],
					],
				]),
				...properties,
			}),
		);
	const area = (clusterExpansionOpacity: number) =>
		stylesFor({clusterExpansionArea: true, clusterExpansionOpacity}).map(
			(entry) => [
				entry.getFill()?.getColor(),
				entry.getStroke()?.getColor(),
			],
		);

	expect(area(1)).toEqual([
		[
			[10, 20, 30, 0.4],
			[40, 50, 60, 0.8],
		],
	]);
	expect(area(0.5)).toEqual([
		[
			[10, 20, 30, 0.2],
			[40, 50, 60, 0.4],
		],
	]);

	const zIndex = (properties: Record<string, unknown>) =>
		Number(stylesFor(properties)[0]?.getZIndex());
	expect(
		zIndex({clusterExpansionArea: true, clusterExpansionOpacity: 1}),
	).toBeLessThan(zIndex({}));
});
