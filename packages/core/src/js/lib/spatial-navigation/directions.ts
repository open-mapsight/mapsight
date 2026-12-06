import type {MapCoordinate} from "./projection";

/**
 * A direction as the user sees it on screen. Arrow keys map to these, so a
 * rotated map still moves to the stop that is visually up, right, down or
 * left of the current one.
 */
export type ScreenDirection = "up" | "right" | "down" | "left";

/** Compass directions; on an unrotated map they match the screen directions. */
export type CardinalDirection = "north" | "east" | "south" | "west";

/** Eight-wind compass point used to describe a move. */
export type CompassPoint =
	| "north"
	| "north-east"
	| "east"
	| "south-east"
	| "south"
	| "south-west"
	| "west"
	| "north-west";

/** Unit vector in screen space (x grows right, y grows down). */
export type ScreenVector = readonly [x: number, y: number];

/**
 * What the user asked for: a screen direction (default for arrow keys), a
 * compass direction that follows the map rotation, or a custom screen vector.
 */
export type DirectionRequest =
	ScreenDirection | {cardinal: CardinalDirection} | {vector: ScreenVector};

export const SCREEN_DIRECTIONS: readonly ScreenDirection[] = [
	"up",
	"right",
	"down",
	"left",
];

/** The compass name of each screen direction on a north-up map. */
export const NORTH_UP_CARDINAL: Readonly<
	Record<ScreenDirection, CardinalDirection>
> = {
	up: "north",
	right: "east",
	down: "south",
	left: "west",
};

const SCREEN_VECTORS: Readonly<Record<ScreenDirection, ScreenVector>> = {
	up: [0, -1],
	right: [1, 0],
	down: [0, 1],
	left: [-1, 0],
};

const CARDINAL_BEARINGS: Readonly<Record<CardinalDirection, number>> = {
	north: 0,
	east: Math.PI / 2,
	south: Math.PI,
	west: (3 * Math.PI) / 2,
};

const COMPASS_POINTS: readonly CompassPoint[] = [
	"north",
	"north-east",
	"east",
	"south-east",
	"south",
	"south-west",
	"west",
	"north-west",
];

const TWO_PI = 2 * Math.PI;

/** Normalize an angle to `[0, 2π)`. */
export function normalizeAngle(angle: number): number {
	const normalized = angle % TWO_PI;
	return normalized < 0 ? normalized + TWO_PI : normalized;
}

/** Whether a view rotation leaves north pointing up (within `tolerance` radians). */
export function isNorthUp(rotation: number, tolerance = 0.01): boolean {
	const normalized = normalizeAngle(rotation);
	return normalized <= tolerance || TWO_PI - normalized <= tolerance;
}

export function screenVector(direction: ScreenDirection): ScreenVector {
	return SCREEN_VECTORS[direction];
}

export function cardinalBearing(direction: CardinalDirection): number {
	return CARDINAL_BEARINGS[direction];
}

/**
 * Screen vector of a compass bearing (radians clockwise from north) on a
 * view rotated by `rotation` (radians, clockwise).
 */
export function screenVectorForBearing(
	bearing: number,
	rotation: number,
): ScreenVector {
	const angle = bearing + rotation;
	return [Math.sin(angle), -Math.cos(angle)];
}

/** Compass bearing (radians clockwise from north) of a screen vector. */
export function bearingOfScreenVector(
	vector: ScreenVector,
	rotation: number,
): number {
	return normalizeAngle(Math.atan2(vector[0], -vector[1]) - rotation);
}

/** Bearing (radians clockwise from north) from one map coordinate to another. */
export function bearingBetween(from: MapCoordinate, to: MapCoordinate): number {
	return normalizeAngle(Math.atan2(to[0] - from[0], to[1] - from[1]));
}

/** Round a bearing (radians clockwise from north) to an eight-wind compass point. */
export function compassPoint(bearing: number): CompassPoint {
	const index = Math.round(normalizeAngle(bearing) / (Math.PI / 4)) % 8;
	return COMPASS_POINTS[index]!;
}

/** Normalized screen vector for a direction request. */
export function resolveDirectionVector(
	direction: DirectionRequest,
	rotation: number,
): ScreenVector {
	if (typeof direction === "string") {
		return screenVector(direction);
	}
	if ("cardinal" in direction) {
		return screenVectorForBearing(
			cardinalBearing(direction.cardinal),
			rotation,
		);
	}
	const [x, y] = direction.vector;
	const length = Math.hypot(x, y);
	if (!Number.isFinite(length) || length === 0) {
		throw new RangeError("Direction vector must have a finite length > 0");
	}
	return [x / length, y / length];
}

/** Screen direction for an arrow key name, or `undefined` for other keys. */
export function screenDirectionForKey(
	key: string,
): ScreenDirection | undefined {
	switch (key) {
		case "ArrowUp":
			return "up";
		case "ArrowRight":
			return "right";
		case "ArrowDown":
			return "down";
		case "ArrowLeft":
			return "left";
		default:
			return undefined;
	}
}
