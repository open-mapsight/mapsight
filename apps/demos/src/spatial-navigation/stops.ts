/** Tag group used by the category filter of the demo. */
export const MODE_TAG_GROUP = "Mode";

export type StopProperties = {
	id: string;
	name: string;
	listInformation: string;
	description: string;
	mapsightIconId: string;
	tagGroups: Record<string, {andJunction: boolean; tags: string[]}>;
};

export type StopFeature = {
	type: "Feature";
	id: string;
	geometry: {type: "Point"; coordinates: [number, number]};
	properties: StopProperties;
};

function stop(
	id: string,
	name: string,
	mode: "Bus" | "Tram",
	coordinates: [number, number],
): StopFeature {
	return {
		type: "Feature",
		id,
		geometry: {type: "Point", coordinates},
		properties: {
			id,
			name,
			listInformation: `${mode} · fictional`,
			description: `<p>Fictional ${mode.toLowerCase()} stop for the spatial navigation demo. Not a real place or operator.</p>`,
			mapsightIconId: "haltestelle",
			tagGroups: {
				[MODE_TAG_GROUP]: {andJunction: false, tags: [mode]},
			},
		},
	};
}

/**
 * Six fictional stops around the demo map centre (zoom 15). Offsets in
 * screen pixels on the unrotated map: East Gate is the easternmost stop, and
 * both Market Square platforms share one coordinate (a coincident stack).
 */
export const SPATIAL_NAV_STOPS: {
	type: "FeatureCollection";
	features: StopFeature[];
} = {
	type: "FeatureCollection",
	features: [
		// (0, 0)
		stop("stop-central", "Central Plaza", "Bus", [10.523575, 52.265383]),
		// (+150, +15): only tram, so the "Bus" filter hides it
		stop("stop-east-gate", "East Gate", "Tram", [10.530012, 52.265777]),
		// (+10, +140)
		stop("stop-north-hill", "North Hill", "Bus", [10.524004, 52.269059]),
		// (-20, -150)
		stop("stop-south-pier", "South Pier", "Bus", [10.522717, 52.261443]),
		// (-160, -10): two platforms at the same coordinate
		stop("stop-market-a", "Market Square A", "Bus", [10.516708, 52.26512]),
		stop("stop-market-b", "Market Square B", "Tram", [10.516708, 52.26512]),
	],
};
