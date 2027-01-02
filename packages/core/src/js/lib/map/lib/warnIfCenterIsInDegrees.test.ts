import {clearUserProjection, setUserProjection} from "ol/proj";

import {afterEach, expect, it, vi} from "vitest";

import {warnIfCenterIsInDegrees} from "./warnIfCenterIsInDegrees";

const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

afterEach(() => {
	warn.mockClear();
	clearUserProjection();
	vi.unstubAllEnvs();
});

it("gives the center in metres", () => {
	vi.stubEnv("NODE_ENV", "development");
	warnIfCenterIsInDegrees({center: [10.5, 52.3], zoom: 12});
	expect(warn).toHaveBeenCalledTimes(1);
	expect(warn.mock.calls[0]?.[0]).toContain(
		"In metres it is [1168855, 6854552].",
	);
});

it.each([
	["metres", {center: [1168854, 6836369], zoom: 12}],
	["a world map", {center: [10, 20], zoom: 2}],
	["no center", {zoom: 12}],
	["the origin", {center: [0, 0], zoom: 12}],
	["no view", undefined],
])("accepts %s", (_name, view) => {
	vi.stubEnv("NODE_ENV", "development");
	warnIfCenterIsInDegrees(view);
	expect(warn).not.toHaveBeenCalled();
});

it("accepts degrees with useGeographic() and in production", () => {
	warnIfCenterIsInDegrees({center: [10.5, 52.3], zoom: 12});
	vi.stubEnv("NODE_ENV", "development");
	setUserProjection("EPSG:4326");
	warnIfCenterIsInDegrees({center: [10.5, 52.3], zoom: 12});
	expect(warn).not.toHaveBeenCalled();
});

it.each([
	["string projection code", "EPSG:4326"],
	["projection object", {getCode: () => "EPSG:4326"}],
])(
	"accepts degrees when view.projection is non-EPSG:3857 (%s)",
	(_name, projection) => {
		vi.stubEnv("NODE_ENV", "development");
		warnIfCenterIsInDegrees({center: [10.5, 52.3], zoom: 12, projection});
		expect(warn).not.toHaveBeenCalled();
	},
);

it("warns when view.projection is explicitly EPSG:3857", () => {
	vi.stubEnv("NODE_ENV", "development");
	warnIfCenterIsInDegrees({
		center: [10.5, 52.3],
		zoom: 12,
		projection: "EPSG:3857",
	});
	expect(warn).toHaveBeenCalledTimes(1);
});
