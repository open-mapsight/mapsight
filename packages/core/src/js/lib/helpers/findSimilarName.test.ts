import {expect, it} from "vitest";

import {findSimilarName} from "./findSimilarName";

it.each([
	["plcaes", ["features", "places"], "places"],
	["Places", ["features", "places"], "places"],
	["featureSource", ["map", "featureSources"], "featureSources"],
	["ulr", ["type", "url"], "url"],
	["trams", ["features", "places"], undefined],
	["x", [], undefined],
])("finds the name meant by %s", (name, knownNames, expected) => {
	expect(findSimilarName(name, knownNames)).toBe(expected);
});
