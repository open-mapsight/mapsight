import type {Geometry} from "@mapsight/core/types";

import {lonLatToWebMercator, webMercatorToLonLat} from "./helpers/geo";

export type EditPosition = [number, number];
export type EditGeometry = Exclude<Geometry, {type: "GeometryCollection"}>;
export interface EditHandle {
	part: number;
	index: number;
	kind: "vertex" | "midpoint";
	position: number[];
}

export function samePoint(a: number[], b: number[]) {
	return a[0] === b[0] && a[1] === b[1];
}

function project(point: number[]) {
	return lonLatToWebMercator(point[0]!, point[1]!);
}

// Work with open paths. Rebuild the closing vertex of each ring after an edit.
function mapParts(
	shape: EditGeometry,
	change: (path: number[][], part: number, closed: boolean) => number[][],
): EditGeometry {
	let part = 0;
	const line = (path: number[][]) => change(path, part++, false);
	const point = (p: number[]) => line([p])[0]!;
	const polygon = (rings: number[][][]) =>
		rings.map((ring) => {
			const vertices = change(ring.slice(0, -1), part++, true);
			return [...vertices, vertices[0]!];
		});
	const {type, coordinates} = shape;
	switch (type) {
		case "Point":
			return {type, coordinates: point(coordinates)};
		case "MultiPoint":
			return {type, coordinates: coordinates.map(point)};
		case "LineString":
			return {type, coordinates: line(coordinates)};
		case "MultiLineString":
			return {type, coordinates: coordinates.map(line)};
		case "Polygon":
			return {type, coordinates: polygon(coordinates)};
		case "MultiPolygon":
			return {type, coordinates: coordinates.map(polygon)};
	}
}

export function editHandles(shape: EditGeometry) {
	const handles: EditHandle[] = [];
	mapParts(shape, (path, part, closed) => {
		path.forEach((position, index) => {
			handles.push({position, part, index, kind: "vertex"});
			const next = path[index + 1] ?? (closed ? path[0] : undefined);
			if (!next) return;
			const [x, y] = project(position);
			const [a, b] = project(next);
			handles.push({
				part,
				index: index + 1,
				kind: "midpoint",
				position: [
					...webMercatorToLonLat((x + a) / 2, (y + b) / 2),
					...position
						.slice(2)
						.map(
							(value, i) => (value + (next[i + 2] ?? value)) / 2,
						),
				],
			});
		});
		return path;
	});
	return handles;
}

export function translate(
	shape: EditGeometry,
	from: EditPosition,
	to: EditPosition,
) {
	const [x, y] = project(from);
	const [a, b] = project(to);
	return mapParts(shape, (path) =>
		path.map((p) => {
			const [u, v] = project(p);
			return [
				...webMercatorToLonLat(u + (a - x), v + (b - y)),
				...p.slice(2),
			];
		}),
	);
}

export function validPath(path: number[][], closed: boolean) {
	const unique = new Set(path.map(([x, y]) => x + "," + y));
	return (
		unique.size >= (closed ? 3 : 2) &&
		!path.some((p, i) => i > 0 && samePoint(p, path[i - 1]!)) &&
		(!closed || !samePoint(path[0]!, path[path.length - 1]!))
	);
}

/** Omitting the destination removes an existing vertex. */
export function editVertex(
	shape: EditGeometry,
	handle: EditHandle,
	to?: EditPosition,
) {
	let valid = false;
	const next = mapParts(shape, (path, part, closed) => {
		if (part !== handle.part) return path;
		const points = path.slice();
		if (to) {
			points.splice(handle.index, handle.kind === "vertex" ? 1 : 0, [
				...to,
				...handle.position.slice(2),
			]);
		} else if (handle.kind === "vertex") points.splice(handle.index, 1);
		// A midpoint has nothing to delete.
		else return path;
		valid = shape.type.endsWith("Point")
			? points.length === 1
			: validPath(points, closed);
		return valid ? points : path;
	});
	return valid ? next : undefined;
}
