import {expect, it} from "vitest";

import {TAG_FILTER, USER_GEOLOCATION} from "../config/constants/controllers";
import {listFilterOptionsSelector} from "./selectors";

it.each([
	[0, 12],
	[34, 0],
	[0, 0],
])(
	"includes [%i, %i] as the device location for list sorting",
	(longitude, latitude) => {
		const state = {
			app: {},
			[TAG_FILTER]: {},
			[USER_GEOLOCATION]: {longitude, latitude},
		};
		expect(
			listFilterOptionsSelector(state).places.geolocation,
		).toMatchObject({
			x: longitude,
			y: latitude,
		});
	},
);
