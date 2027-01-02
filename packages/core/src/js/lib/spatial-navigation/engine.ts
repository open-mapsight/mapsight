/**
 * Pure spatial keyboard navigation between visible point features.
 *
 * All ranking happens in screen space: the stops are projected with the
 * current view (including rotation), so "right" always means visually right.
 * Nothing here touches the DOM, Redux or OpenLayers.
 */
import {
	type CompassPoint,
	type DirectionRequest,
	type ScreenVector,
	bearingBetween,
	compassPoint,
	resolveDirectionVector,
} from "./directions";
import {
	type MapCoordinate,
	type ScreenPoint,
	type ViewProjectionState,
	isOnScreen,
	projectToScreen,
	screenToMap,
	viewCenterPixel,
} from "./projection";

export * from "./directions";
export * from "./projection";

export type SpatialStopId = string;

/** A stop before projection, with a coordinate in the view projection. */
export type SpatialStopInput = {
	id: string | number;
	coordinate: MapCoordinate;
};

/** A stop that is visible in the current view. */
export type ProjectedStop = {
	id: SpatialStopId;
	coordinate: MapCoordinate;
	point: ScreenPoint;
};

export type SpatialNavigationOptions = {
	/**
	 * Half opening angle (radians) of the search cone around the requested
	 * direction. The default `π / 4` makes the four cones cover the plane, so
	 * every stop that is not stacked on the origin is reachable.
	 */
	coneHalfAngle?: number;
	/**
	 * Stops whose screen positions are within this many CSS pixels are treated
	 * as one stack (coincident or overlapping markers). Default `6`.
	 */
	coincidenceTolerance?: number;
	/** Weight of the off-axis distance when ranking candidates. Default `2`. */
	offAxisWeight?: number;
};

export type ResolvedSpatialNavigationOptions =
	Required<SpatialNavigationOptions>;

export const DEFAULT_SPATIAL_NAVIGATION_OPTIONS: ResolvedSpatialNavigationOptions =
	Object.freeze({
		coneHalfAngle: Math.PI / 4,
		coincidenceTolerance: 6,
		offAxisWeight: 2,
	});

const SCORE_EPSILON = 1e-6;
const ANGLE_EPSILON = 1e-9;

export function resolveSpatialNavigationOptions(
	options?: SpatialNavigationOptions,
): ResolvedSpatialNavigationOptions {
	return {...DEFAULT_SPATIAL_NAVIGATION_OPTIONS, ...stripUndefined(options)};
}

function stripUndefined<T extends object>(value?: T): Partial<T> {
	return value
		? (Object.fromEntries(
				Object.entries(value).filter(([, v]) => v !== undefined),
			) as Partial<T>)
		: {};
}

function isDigit(char: string | undefined) {
	return char !== undefined && char >= "0" && char <= "9";
}

/**
 * Deterministic, locale-independent natural order for stop ids: digit runs
 * compare by numeric value (`stop-2` < `stop-10`), everything else by code
 * unit. Used for every tie-break so results never depend on input order.
 */
export function compareStopIds(a: string, b: string): number {
	if (a === b) {
		return 0;
	}
	const left = a.match(/\d+|\D+/g) ?? [];
	const right = b.match(/\d+|\D+/g) ?? [];
	const length = Math.min(left.length, right.length);
	for (let index = 0; index < length; index++) {
		const x = left[index]!;
		const y = right[index]!;
		if (x === y) {
			continue;
		}
		if (isDigit(x[0]) && isDigit(y[0])) {
			const xs = x.replace(/^0+(?=\d)/, "");
			const ys = y.replace(/^0+(?=\d)/, "");
			if (xs.length !== ys.length) {
				return xs.length - ys.length;
			}
			if (xs !== ys) {
				return xs < ys ? -1 : 1;
			}
			continue;
		}
		return x < y ? -1 : 1;
	}
	if (left.length !== right.length) {
		return left.length - right.length;
	}
	return a < b ? -1 : 1;
}

/** Minimal GeoJSON-like feature accepted by {@link stopsFromPointFeatures}. */
export type PointFeatureLike = {
	id?: string | number | null;
	geometry?: {type: string; coordinates?: unknown} | null;
	properties?: {id?: unknown} | null;
};

function isCoordinate(value: unknown): value is MapCoordinate {
	return (
		Array.isArray(value) &&
		value.length >= 2 &&
		Number.isFinite(value[0]) &&
		Number.isFinite(value[1])
	);
}

/**
 * Point stops of a feature collection. Non-point geometries and features
 * without an id are skipped. `toViewCoordinate` converts from the data
 * projection to the view projection.
 */
export function stopsFromPointFeatures(
	features: Iterable<PointFeatureLike>,
	toViewCoordinate: (coordinate: MapCoordinate) => MapCoordinate = (c) => c,
): SpatialStopInput[] {
	const stops: SpatialStopInput[] = [];
	for (const feature of features) {
		const geometry = feature.geometry;
		if (geometry?.type !== "Point" || !isCoordinate(geometry.coordinates)) {
			continue;
		}
		const rawId = feature.id ?? feature.properties?.id;
		if (typeof rawId !== "string" && typeof rawId !== "number") {
			continue;
		}
		const coordinate = toViewCoordinate([
			geometry.coordinates[0],
			geometry.coordinates[1],
		]);
		if (isCoordinate(coordinate)) {
			stops.push({id: rawId, coordinate});
		}
	}
	return stops;
}

/**
 * Project stops with the view and keep those inside the viewport (grown by
 * `viewportMargin` pixels). The result is sorted by id; duplicate ids keep
 * their first occurrence.
 */
export function projectStops(
	stops: Iterable<SpatialStopInput>,
	view: ViewProjectionState,
	{viewportMargin = 0}: {viewportMargin?: number} = {},
): ProjectedStop[] {
	const seen = new Set<string>();
	const projected: ProjectedStop[] = [];
	for (const stop of stops) {
		const id = String(stop.id);
		if (seen.has(id)) {
			continue;
		}
		seen.add(id);
		const point = projectToScreen(stop.coordinate, view);
		if (
			Number.isFinite(point[0]) &&
			Number.isFinite(point[1]) &&
			isOnScreen(point, view.size, viewportMargin)
		) {
			projected.push({id, coordinate: stop.coordinate, point});
		}
	}
	return projected.sort((a, b) => compareStopIds(a.id, b.id));
}

function screenDistance(a: ScreenPoint, b: ScreenPoint) {
	return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

/**
 * Partition stops into stacks of coincident or overlapping markers: stops are
 * connected when their screen distance is at most `tolerance`, and a stack is
 * a connected group. Each stack is sorted by id and the stacks are sorted by
 * their first id, so the result does not depend on input order.
 */
export function groupCoincidentStops(
	stops: readonly ProjectedStop[],
	tolerance = DEFAULT_SPATIAL_NAVIGATION_OPTIONS.coincidenceTolerance,
): ProjectedStop[][] {
	const parent = stops.map((_, index) => index);
	const find = (index: number): number => {
		let root = index;
		while (parent[root] !== root) {
			root = parent[root]!;
		}
		let current = index;
		while (parent[current] !== root) {
			const next = parent[current]!;
			parent[current] = root;
			current = next;
		}
		return root;
	};
	const union = (a: number, b: number) => {
		const rootA = find(a);
		const rootB = find(b);
		if (rootA !== rootB) {
			parent[Math.max(rootA, rootB)] = Math.min(rootA, rootB);
		}
	};

	if (tolerance >= 0) {
		// Grid buckets keep this linear for evenly spread stops.
		const cellSize = Math.max(tolerance, 1);
		const buckets = new Map<string, number[]>();
		stops.forEach((stop, index) => {
			const cellX = Math.floor(stop.point[0] / cellSize);
			const cellY = Math.floor(stop.point[1] / cellSize);
			for (let x = cellX - 1; x <= cellX + 1; x++) {
				for (let y = cellY - 1; y <= cellY + 1; y++) {
					for (const other of buckets.get(`${x}:${y}`) ?? []) {
						if (
							screenDistance(stop.point, stops[other]!.point) <=
							tolerance
						) {
							union(index, other);
						}
					}
				}
			}
			const key = `${cellX}:${cellY}`;
			const bucket = buckets.get(key);
			if (bucket) {
				bucket.push(index);
			} else {
				buckets.set(key, [index]);
			}
		});
	}

	const groups = new Map<number, ProjectedStop[]>();
	stops.forEach((stop, index) => {
		const root = find(index);
		const group = groups.get(root);
		if (group) {
			group.push(stop);
		} else {
			groups.set(root, [stop]);
		}
	});
	return [...groups.values()]
		.map((group) => group.sort((a, b) => compareStopIds(a.id, b.id)))
		.sort((a, b) => compareStopIds(a[0]!.id, b[0]!.id));
}

/** Position of a stop within its stack. */
export type StackInfo = {
	/** Ids of all stops in the stack, in deterministic id order. */
	ids: SpatialStopId[];
	/** Zero-based index of the stop within `ids`. */
	index: number;
	size: number;
};

function stackInfo(stack: readonly ProjectedStop[], id: string): StackInfo {
	const ids = stack.map((stop) => stop.id);
	return {ids, index: Math.max(0, ids.indexOf(id)), size: ids.length};
}

function findStack(groups: readonly ProjectedStop[][], id: string) {
	return groups.find((group) => group.some((stop) => stop.id === id));
}

/** A candidate in the requested direction, with its ranking measures. */
export type RankedCandidate = {
	stop: ProjectedStop;
	/** Screen distance from the origin in CSS pixels. */
	distance: number;
	/** Distance along the requested direction. */
	along: number;
	/** Absolute distance perpendicular to the requested direction. */
	across: number;
	/** Angle (radians) between the requested direction and the candidate. */
	angle: number;
	/** Lower is better: `distance + offAxisWeight * across`. */
	score: number;
};

function compareCandidates(a: RankedCandidate, b: RankedCandidate) {
	if (Math.abs(a.score - b.score) > SCORE_EPSILON) {
		return a.score - b.score;
	}
	if (Math.abs(a.across - b.across) > SCORE_EPSILON) {
		return a.across - b.across;
	}
	return compareStopIds(a.stop.id, b.stop.id);
}

/**
 * Rank stops inside the cone around `vector` (a unit screen vector) as seen
 * from `origin`. Stops within the coincidence tolerance of the origin have no
 * direction and are never candidates; neither are `excludeIds`.
 */
export function rankDirectionalCandidates(
	origin: ScreenPoint,
	vector: ScreenVector,
	stops: readonly ProjectedStop[],
	{
		excludeIds,
		...options
	}: SpatialNavigationOptions & {excludeIds?: ReadonlySet<string>} = {},
): RankedCandidate[] {
	const {coneHalfAngle, coincidenceTolerance, offAxisWeight} =
		resolveSpatialNavigationOptions(options);
	const candidates: RankedCandidate[] = [];
	for (const stop of stops) {
		if (excludeIds?.has(stop.id)) {
			continue;
		}
		const dx = stop.point[0] - origin[0];
		const dy = stop.point[1] - origin[1];
		const distance = Math.hypot(dx, dy);
		if (distance <= coincidenceTolerance) {
			continue;
		}
		const along = dx * vector[0] + dy * vector[1];
		if (along <= 0) {
			continue;
		}
		const across = Math.abs(dx * vector[1] - dy * vector[0]);
		const angle = Math.atan2(across, along);
		if (angle > coneHalfAngle + ANGLE_EPSILON) {
			continue;
		}
		candidates.push({
			stop,
			distance,
			along,
			across,
			angle,
			score: distance + offAxisWeight * across,
		});
	}
	return candidates.sort(compareCandidates);
}

/** Where a move starts. */
export type NavigationOrigin =
	| {
			/** The active stop is visible. */
			kind: "stop";
			id: SpatialStopId;
			point: ScreenPoint;
			coordinate: MapCoordinate;
	  }
	| {
			/**
			 * The active stop is hidden (filtered out or outside the view); the
			 * move continues from where it was last seen.
			 */
			kind: "last-position";
			id: SpatialStopId | null;
			point: ScreenPoint;
			coordinate: MapCoordinate;
	  }
	| {
			/** Nothing is active yet; start at the view centre. */
			kind: "view-center";
			point: ScreenPoint;
			coordinate: MapCoordinate;
	  };

export type SpatialNavigationState = {
	/** Visible, filtered, projected stops (see {@link projectStops}). */
	stops: readonly ProjectedStop[];
	view: ViewProjectionState;
	/** The stop the user is on, if any. */
	activeId?: string | number | null;
	/**
	 * Map coordinate (view projection) where the active stop was last seen.
	 * Lets navigation continue after the stop was filtered out.
	 */
	lastKnownCoordinate?: MapCoordinate | null;
	options?: SpatialNavigationOptions;
};

/** Resolve the origin of the next move. */
export function resolveOrigin({
	stops,
	view,
	activeId,
	lastKnownCoordinate,
}: SpatialNavigationState): NavigationOrigin {
	const id = activeId == null ? null : String(activeId);
	const active = id === null ? undefined : stops.find((s) => s.id === id);
	if (active) {
		return {
			kind: "stop",
			id: active.id,
			point: active.point,
			coordinate: active.coordinate,
		};
	}
	if (lastKnownCoordinate) {
		return {
			kind: "last-position",
			id,
			point: projectToScreen(lastKnownCoordinate, view),
			coordinate: lastKnownCoordinate,
		};
	}
	const point = viewCenterPixel(view);
	return {kind: "view-center", point, coordinate: screenToMap(point, view)};
}

export type SpatialMoveResult =
	| {
			type: "moved";
			origin: NavigationOrigin;
			target: ProjectedStop;
			candidate: RankedCandidate;
			/** The target's stack; the target is always its first (lowest id) stop. */
			stack: StackInfo;
			/** Compass point of the move, from map coordinates. */
			compass: CompassPoint;
			visibleCount: number;
	  }
	| {
			/** No visible stop in the requested direction. */
			type: "empty";
			origin: NavigationOrigin;
			visibleCount: number;
	  }
	| {
			/** No stop is visible at all. */
			type: "none-visible";
			origin: NavigationOrigin;
	  };

/**
 * Move from the active stop (or its last known position, or the view centre)
 * to the best visible stop in `direction`.
 *
 * Stops stacked on the origin are skipped (use {@link cycleStack} for them).
 * When the best candidate belongs to a stack, the stack's first stop in id
 * order is chosen so the result is stable regardless of sub-pixel offsets.
 */
export function moveInDirection(
	state: SpatialNavigationState & {direction: DirectionRequest},
): SpatialMoveResult {
	const origin = resolveOrigin(state);
	const {stops, view} = state;
	if (stops.length === 0) {
		return {type: "none-visible", origin};
	}
	const options = resolveSpatialNavigationOptions(state.options);
	const groups = groupCoincidentStops(stops, options.coincidenceTolerance);
	const excludeIds = new Set(
		origin.kind === "stop"
			? findStack(groups, origin.id)?.map((s) => s.id)
			: [],
	);
	const vector = resolveDirectionVector(state.direction, view.rotation);
	const [best] = rankDirectionalCandidates(origin.point, vector, stops, {
		...options,
		excludeIds,
	});
	if (!best) {
		return {type: "empty", origin, visibleCount: stops.length};
	}
	const stack = findStack(groups, best.stop.id) ?? [best.stop];
	const target = stack[0]!;
	return {
		type: "moved",
		origin,
		target,
		candidate: best,
		stack: stackInfo(stack, target.id),
		compass: compassPoint(
			bearingBetween(origin.coordinate, target.coordinate),
		),
		visibleCount: stops.length,
	};
}

export type StackCycleResult =
	| {type: "cycled"; target: ProjectedStop; stack: StackInfo}
	/** The active stop is visible but not stacked with others. */
	| {type: "single"; stack: StackInfo}
	/** No visible active stop to cycle from. */
	| {type: "no-active"};

/**
 * Step through the stops stacked on the active stop (coincident or
 * overlapping markers) in id order, wrapping around.
 */
export function cycleStack(
	state: SpatialNavigationState & {step?: 1 | -1},
): StackCycleResult {
	const origin = resolveOrigin(state);
	if (origin.kind !== "stop") {
		return {type: "no-active"};
	}
	const {coincidenceTolerance} = resolveSpatialNavigationOptions(
		state.options,
	);
	const groups = groupCoincidentStops(state.stops, coincidenceTolerance);
	const stack = findStack(groups, origin.id)!;
	const info = stackInfo(stack, origin.id);
	if (info.size < 2) {
		return {type: "single", stack: info};
	}
	const index = (info.index + (state.step ?? 1) + info.size) % info.size;
	const target = stack[index]!;
	return {type: "cycled", target, stack: stackInfo(stack, target.id)};
}

export type NearestStopResult =
	| {
			type: "nearest";
			origin: NavigationOrigin;
			target: ProjectedStop;
			stack: StackInfo;
			/** Screen distance in CSS pixels. */
			distance: number;
			compass: CompassPoint | null;
			visibleCount: number;
	  }
	| {type: "none-visible"; origin: NavigationOrigin};

/**
 * The visible stop closest to the origin, in any direction. Recovers after
 * the active stop was filtered out. With a visible active stop, its own stack
 * is skipped so the result is its nearest neighbour.
 */
export function nearestStop(state: SpatialNavigationState): NearestStopResult {
	const origin = resolveOrigin(state);
	const options = resolveSpatialNavigationOptions(state.options);
	const groups = groupCoincidentStops(
		state.stops,
		options.coincidenceTolerance,
	);
	const exclude = new Set(
		origin.kind === "stop"
			? findStack(groups, origin.id)?.map((s) => s.id)
			: [],
	);
	let best: {stop: ProjectedStop; distance: number} | undefined;
	for (const stop of state.stops) {
		if (exclude.has(stop.id)) {
			continue;
		}
		const distance = screenDistance(origin.point, stop.point);
		if (
			!best ||
			distance < best.distance - SCORE_EPSILON ||
			(Math.abs(distance - best.distance) <= SCORE_EPSILON &&
				compareStopIds(stop.id, best.stop.id) < 0)
		) {
			best = {stop, distance};
		}
	}
	if (!best) {
		return {type: "none-visible", origin};
	}
	const stack = findStack(groups, best.stop.id) ?? [best.stop];
	const target = stack[0]!;
	const distance = screenDistance(origin.point, target.point);
	return {
		type: "nearest",
		origin,
		target,
		stack: stackInfo(stack, target.id),
		distance,
		compass:
			distance > options.coincidenceTolerance
				? compassPoint(
						bearingBetween(origin.coordinate, target.coordinate),
					)
				: null,
		visibleCount: state.stops.length,
	};
}

/** Stack info for a visible stop, or `undefined` when it is not visible. */
export function stackOfStop(
	stops: readonly ProjectedStop[],
	id: string | number,
	options?: SpatialNavigationOptions,
): StackInfo | undefined {
	const key = String(id);
	const {coincidenceTolerance} = resolveSpatialNavigationOptions(options);
	const stack = findStack(
		groupCoincidentStops(stops, coincidenceTolerance),
		key,
	);
	return stack ? stackInfo(stack, key) : undefined;
}
