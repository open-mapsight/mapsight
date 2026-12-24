import {transform} from "ol/proj";

import {afterEach, expect, it, vi} from "vitest";

import {createMapsightStore} from "@/index";
import {set} from "@/lib/base/actions";

import {ProjectionsController} from "./controller";
import {type ProjectionsConfig, projectionsConfigSchema} from "./schema";

const UTM_33: [string, string] = [
	"EPSG:25833",
	"+proj=utm +zone=33 +ellps=GRS80 +units=m +no_defs",
];
const GAUSS_KRUEGER: [string, string] = [
	"EPSG:31467",
	"+proj=tmerc +lat_0=0 +lon_0=9 +k=1 +x_0=3500000 +y_0=0 +ellps=bessel +units=m +no_defs",
];

afterEach(() => vi.restoreAllMocks());

function createStore(projections: ProjectionsConfig) {
	return createMapsightStore(
		{projections: new ProjectionsController("projections")},
		{},
		{projections: projectionsConfigSchema.parse(projections)},
	);
}

it("registers the projections from the config with OpenLayers", () => {
	const store = createStore([UTM_33]);

	expect(transform([15, 0], "EPSG:4326", "EPSG:25833")[0]).toBeCloseTo(
		500_000,
	);

	store.dispatch(set(["projections"], [UTM_33, GAUSS_KRUEGER]));

	expect(transform([9, 0], "EPSG:4326", "EPSG:31467")[0]).toBeCloseTo(
		3_500_000,
	);
});

it("warns about a code without a definition", () => {
	const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

	createStore(["EPSG:3857", "EPSG:2154"]);

	expect(warn).toHaveBeenCalledOnce();
	expect(warn).toHaveBeenCalledWith(expect.stringContaining('"EPSG:2154"'));
});
