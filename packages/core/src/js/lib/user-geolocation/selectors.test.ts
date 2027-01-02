import {describe, expect, it} from "vitest";

import {ERROR_PERMISSION_DENIED} from "./actions";
import {createUserGeolocationAsFeatureSelector} from "./selectors";

describe("createUserGeolocationAsFeatureSelector", () => {
	const select = createUserGeolocationAsFeatureSelector("location");

	it.each([
		[0, 12],
		[34, 0],
		[0, 0],
	])("keeps the point [%i, %i]", (longitude, latitude) => {
		const source = select({location: {longitude, latitude}});
		expect(source.data?.features?.[0]?.geometry).toEqual({
			type: "Point",
			coordinates: [longitude, latitude],
		});
	});

	it.each([{longitude: 0}, {latitude: 0}])(
		"omits incomplete positions %o",
		(location) => {
			expect(select({location}).data).toBeNull();
		},
	);

	it("omits the previous position after a failure", () => {
		const location = {
			longitude: 0,
			latitude: 12,
			error: ERROR_PERMISSION_DENIED,
		};
		expect(select({location})).toMatchObject({
			data: null,
			error: ERROR_PERMISSION_DENIED,
		});
	});
});
