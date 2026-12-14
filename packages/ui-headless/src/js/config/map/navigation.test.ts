import {expect, it} from "vitest";

import {resolveFeatureFitOptions} from "./navigation";

it("keeps automatic fit padding local to each request and ignores malformed insets", () => {
	const first = resolveFeatureFitOptions();
	expect(first).toMatchObject({
		duration: 300,
		maxZoom: 17,
		skipIfInView: true,
		keepZoom: false,
		padding: [32, 32, 32, 32],
	});
	first.padding[0] = 100;
	expect(resolveFeatureFitOptions({padding: [1, 2, NaN, 4]}).padding).toEqual(
		[32, 32, 32, 32],
	);
	expect(resolveFeatureFitOptions(undefined, true).keepZoom).toBe(true);
	const padding = [1, 2, 3, 4];
	const copied = resolveFeatureFitOptions({padding}).padding;
	expect(copied).toEqual(padding);
	expect(copied).not.toBe(padding);
	expect(
		resolveFeatureFitOptions({
			duration: Number.NaN,
			maxZoom: Number.POSITIVE_INFINITY,
			minResolution: -1,
		}),
	).toMatchObject({duration: 300, maxZoom: 17, minResolution: undefined});
});

it("respects zero duration and zoom and explicit opt-outs during resize", () => {
	const options = {
		duration: 0,
		maxZoom: 0,
		minResolution: 2,
		keepZoom: false,
		skipIfInView: false,
		padding: [0, 1, 2, 3],
	};
	expect(resolveFeatureFitOptions(options, true)).toEqual(options);
});
