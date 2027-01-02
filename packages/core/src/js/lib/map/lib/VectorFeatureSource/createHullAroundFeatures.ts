import type OlFeature from "ol/Feature";
import type {Coordinate} from "ol/coordinate";
import Polygon from "ol/geom/Polygon";

/** Corner points per feature; a multiple of four, so all corners are alike. */
const CORNER_STEPS = 36;

const cross = (o: Coordinate, a: Coordinate, b: Coordinate) =>
	(a[0]! - o[0]!) * (b[1]! - o[1]!) - (a[1]! - o[1]!) * (b[0]! - o[0]!);

/** One half of a convex hull (monotone chain) without its last point. */
function halfHull(points: Coordinate[]) {
	const hull: Coordinate[] = [];
	for (const point of points) {
		while (
			hull.length > 1 &&
			cross(hull.at(-2)!, hull.at(-1)!, point) <= 0
		) {
			hull.pop();
		}
		hull.push(point);
	}
	return hull.slice(0, -1);
}

/**
 * Convex hull with rounded corners around the extents of the given features,
 * `padding` map units away from them. Also works for one or two points.
 */
export default function createHullAroundFeatures(
	features: OlFeature[],
	padding: number,
): Polygon | null {
	const points: Coordinate[] = [];
	for (const feature of features) {
		const extent = feature.getGeometry()?.getExtent();
		// a point has an extent without area, only inverted ones are unusable
		if (!extent || extent[0]! > extent[2]! || extent[1]! > extent[3]!) {
			continue;
		}
		for (let step = 0; step < CORNER_STEPS; step++) {
			const angle = ((step + 0.5) / CORNER_STEPS) * 2 * Math.PI;
			const x = Math.cos(angle);
			const y = Math.sin(angle);
			points.push([
				extent[x < 0 ? 0 : 2]! + x * padding,
				extent[y < 0 ? 1 : 3]! + y * padding,
			]);
		}
	}
	if (!points.length) return null;

	points.sort((a, b) => a[0]! - b[0]! || a[1]! - b[1]!);
	const ring = [...halfHull(points), ...halfHull(points.toReversed())];
	return new Polygon([[...ring, ring[0]!]]);
}
