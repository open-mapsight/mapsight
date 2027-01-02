import {describe, expect, it} from "vitest";

import {
	type ProjectedStop,
	type SpatialStopInput,
	type ViewProjectionState,
	compareStopIds,
	cycleStack,
	groupCoincidentStops,
	moveInDirection,
	nearestStop,
	projectStops,
	rankDirectionalCandidates,
	resolveOrigin,
	stackOfStop,
	stopsFromPointFeatures,
} from "@/lib/spatial-navigation/engine";

/** Map units equal pixels: screen = (200 + x, 150 - y) when north is up. */
const view: ViewProjectionState = {
	center: [0, 0],
	resolution: 1,
	rotation: 0,
	size: [400, 300],
};

const STOPS: SpatialStopInput[] = [
	{id: "central", coordinate: [0, 0]},
	{id: "east-gate", coordinate: [100, 10]},
	{id: "far-east", coordinate: [180, 0]},
	{id: "north-hill", coordinate: [5, 100]},
	{id: "market-b", coordinate: [-100, -20]},
	{id: "market-a", coordinate: [-100, -20]},
	{id: "south-pier", coordinate: [-10, -120]},
];

function project(stops = STOPS, v = view) {
	return projectStops(stops, v);
}

function moveFrom(
	activeId: string | null,
	direction: Parameters<typeof moveInDirection>[0]["direction"],
	stops: readonly ProjectedStop[] = project(),
	extra: Partial<Parameters<typeof moveInDirection>[0]> = {},
) {
	return moveInDirection({stops, view, activeId, direction, ...extra});
}

function targetOf(result: ReturnType<typeof moveInDirection>) {
	return result.type === "moved" ? result.target.id : result.type;
}

function reversed<T>(items: readonly T[]) {
	return [...items].reverse();
}

describe("stop ids", () => {
	it("orders ids naturally and deterministically", () => {
		const ids = ["stop-10", "stop-2", "b", "a", "stop-02", "stop-1"];
		expect([...ids].sort(compareStopIds)).toEqual([
			"a",
			"b",
			"stop-1",
			"stop-02",
			"stop-2",
			"stop-10",
		]);
		expect(compareStopIds("x", "x")).toBe(0);
		expect(Math.sign(compareStopIds("stop-02", "stop-2"))).toBe(
			-Math.sign(compareStopIds("stop-2", "stop-02")),
		);
	});
});

describe("collecting and projecting stops", () => {
	it("keeps point features with ids and converts their coordinates", () => {
		const stops = stopsFromPointFeatures(
			[
				{id: "a", geometry: {type: "Point", coordinates: [1, 2]}},
				{
					geometry: {type: "Point", coordinates: [3, 4]},
					properties: {id: 7},
				},
				{
					id: "line",
					geometry: {
						type: "LineString",
						coordinates: [
							[0, 0],
							[1, 1],
						],
					},
				},
				{geometry: {type: "Point", coordinates: [5, 6]}},
				{
					id: "broken",
					geometry: {type: "Point", coordinates: [Number.NaN, 1]},
				},
				{id: "empty", geometry: null},
			],
			([x, y]) => [x * 10, y * 10],
		);
		expect(stops).toEqual([
			{id: "a", coordinate: [10, 20]},
			{id: 7, coordinate: [30, 40]},
		]);
	});

	it("drops stops outside the viewport, dedupes ids and sorts by id", () => {
		const projected = projectStops(
			[
				{id: "stop-10", coordinate: [0, 0]},
				{id: "stop-2", coordinate: [10, 0]},
				{id: "stop-2", coordinate: [20, 0]},
				{id: "outside", coordinate: [500, 0]},
				{id: "edge", coordinate: [200, 0]},
			],
			view,
		);
		expect(projected.map((s) => s.id)).toEqual([
			"edge",
			"stop-2",
			"stop-10",
		]);
		expect(projected.find((s) => s.id === "stop-2")?.point).toEqual([
			210, 150,
		]);
		expect(
			projectStops([{id: "near", coordinate: [205, 0]}], view, {
				viewportMargin: 10,
			}),
		).toHaveLength(1);
	});
});

describe("directional moves", () => {
	it("moves to the nearest stop on the axis of each screen direction", () => {
		expect(targetOf(moveFrom("central", "right"))).toBe("east-gate");
		expect(targetOf(moveFrom("central", "up"))).toBe("north-hill");
		expect(targetOf(moveFrom("central", "down"))).toBe("south-pier");
		expect(targetOf(moveFrom("central", "left"))).toBe("market-a");
		expect(targetOf(moveFrom("east-gate", "right"))).toBe("far-east");
		expect(targetOf(moveFrom("east-gate", "left"))).toBe("central");
	});

	it("reports the compass point and visible count of a move", () => {
		const result = moveFrom("central", "right");
		expect(result).toMatchObject({
			type: "moved",
			compass: "east",
			visibleCount: 7,
			origin: {kind: "stop", id: "central"},
			stack: {ids: ["east-gate"], index: 0, size: 1},
		});
	});

	it("prefers stops on the axis over slightly closer stops off the axis", () => {
		const stops = project([
			{id: "origin", coordinate: [0, 0]},
			{id: "on-axis", coordinate: [100, 0]},
			{id: "off-axis", coordinate: [80, 60]},
		]);
		const ranked = rankDirectionalCandidates([200, 150], [1, 0], stops);
		expect(ranked.map((c) => c.stop.id)).toEqual(["on-axis", "off-axis"]);
		expect(ranked[1]).toMatchObject({distance: 100, along: 80, across: 60});
	});

	it("only considers stops inside the cone", () => {
		const stops = project([
			{id: "origin", coordinate: [0, 0]},
			{id: "steep", coordinate: [50, 90]},
		]);
		expect(targetOf(moveFrom("origin", "right", stops))).toBe("empty");
		expect(targetOf(moveFrom("origin", "up", stops))).toBe("steep");
		expect(
			targetOf(
				moveFrom("origin", "right", stops, {
					// atan(90 / 50) ≈ 61°
					options: {coneHalfAngle: (62 * Math.PI) / 180},
				}),
			),
		).toBe("steep");
	});

	it("breaks exact ties by the smaller off-axis distance, then by id", () => {
		const tied: SpatialStopInput[] = [
			{id: "origin", coordinate: [0, 0]},
			{id: "stop-10", coordinate: [100, 30]},
			{id: "stop-2", coordinate: [100, -30]},
		];
		for (const order of [tied, reversed(tied)]) {
			expect(targetOf(moveFrom("origin", "right", project(order)))).toBe(
				"stop-2",
			);
		}
		// equal score (distance + 2 * across): the stop on the axis wins
		const equalScore = project([
			{id: "origin", coordinate: [0, 0]},
			{id: "a-off-axis", coordinate: [Math.sqrt(80 ** 2 - 10 ** 2), 10]},
			{id: "z-on-axis", coordinate: [100, 0]},
		]);
		const ranked = rankDirectionalCandidates(
			[200, 150],
			[1, 0],
			equalScore,
		);
		expect(ranked[0]!.score).toBeCloseTo(ranked[1]!.score, 9);
		expect(ranked.map((c) => c.stop.id)).toEqual([
			"z-on-axis",
			"a-off-axis",
		]);
	});

	it("explains an empty direction instead of moving", () => {
		const result = moveFrom("far-east", "right");
		expect(result).toMatchObject({
			type: "empty",
			origin: {kind: "stop", id: "far-east"},
			visibleCount: 7,
		});
	});

	it("reports when no stop is visible at all", () => {
		expect(moveFrom("central", "right", [])).toMatchObject({
			type: "none-visible",
			origin: {kind: "view-center"},
		});
	});
});

describe("coincident and overlapping stops", () => {
	it("lands on the lowest id of a stack regardless of input order", () => {
		for (const order of [STOPS, reversed(STOPS)]) {
			const result = moveFrom("central", "left", project(order));
			expect(result).toMatchObject({
				type: "moved",
				target: {id: "market-a"},
				stack: {ids: ["market-a", "market-b"], index: 0, size: 2},
			});
		}
	});

	it("does not let a sub-pixel offset pick a different stack member", () => {
		const stops = project(
			STOPS.map((stop) =>
				stop.id === "market-b"
					? {...stop, coordinate: [-99.7, -20] as const}
					: stop,
			),
		);
		expect(targetOf(moveFrom("central", "left", stops))).toBe("market-a");
	});

	it("skips stack mates for directional moves", () => {
		expect(targetOf(moveFrom("market-a", "right"))).toBe("central");
		expect(targetOf(moveFrom("market-b", "right"))).toBe("central");
		expect(targetOf(moveFrom("market-a", "left"))).toBe("empty");
	});

	it("cycles through a stack in id order and wraps", () => {
		const stops = project();
		const first = cycleStack({stops, view, activeId: "market-a"});
		expect(first).toMatchObject({
			type: "cycled",
			target: {id: "market-b"},
			stack: {index: 1, size: 2},
		});
		expect(cycleStack({stops, view, activeId: "market-b"})).toMatchObject({
			type: "cycled",
			target: {id: "market-a"},
			stack: {index: 0},
		});
		expect(
			cycleStack({stops, view, activeId: "market-a", step: -1}),
		).toMatchObject({target: {id: "market-b"}});
		expect(cycleStack({stops, view, activeId: "central"})).toMatchObject({
			type: "single",
			stack: {size: 1},
		});
		expect(
			cycleStack({
				stops: project(STOPS.slice(1)),
				view,
				activeId: "central",
			}),
		).toEqual({type: "no-active"});
	});

	it("groups chains of overlapping markers into one deterministic stack", () => {
		const chain: SpatialStopInput[] = [
			{id: "r", coordinate: [10, 0]},
			{id: "p", coordinate: [0, 0]},
			{id: "s", coordinate: [20, 0]},
			{id: "q", coordinate: [5, 0]},
		];
		for (const order of [chain, reversed(chain)]) {
			const groups = groupCoincidentStops(projectStops(order, view), 6);
			expect(groups.map((g) => g.map((s) => s.id))).toEqual([
				["p", "q", "r"],
				["s"],
			]);
		}
		expect(stackOfStop(project(), "market-b")).toEqual({
			ids: ["market-a", "market-b"],
			index: 1,
			size: 2,
		});
		expect(stackOfStop(project(), "hidden")).toBeUndefined();
	});

	it("treats stops as separate when the tolerance allows", () => {
		const stops = project([
			{id: "a", coordinate: [0, 0]},
			{id: "b", coordinate: [3, 0]},
		]);
		expect(groupCoincidentStops(stops, 0)).toHaveLength(2);
		expect(
			targetOf(
				moveFrom("a", "right", stops, {
					options: {coincidenceTolerance: 0},
				}),
			),
		).toBe("b");
		expect(targetOf(moveFrom("a", "right", stops))).toBe("empty");
	});
});

describe("rotated views", () => {
	const rotated: ViewProjectionState = {...view, rotation: Math.PI / 2};

	it("follows what the user sees: right is north when north points right", () => {
		const stops = projectStops(STOPS, rotated);
		const result = moveInDirection({
			stops,
			view: rotated,
			activeId: "central",
			direction: "right",
		});
		expect(result).toMatchObject({
			type: "moved",
			target: {id: "north-hill"},
			compass: "north",
		});
		expect(
			targetOf(
				moveInDirection({
					stops,
					view: rotated,
					activeId: "central",
					direction: "down",
				}),
			),
		).toBe("east-gate");
	});

	it("rotates compass requests into screen space", () => {
		const stops = projectStops(STOPS, rotated);
		const east = moveInDirection({
			stops,
			view: rotated,
			activeId: "central",
			direction: {cardinal: "east"},
		});
		expect(targetOf(east)).toBe("east-gate");
		expect(east).toMatchObject({compass: "east"});
	});

	it("re-evaluates visibility after rotation", () => {
		// far-east leaves the 300 px high viewport once east points down
		expect(projectStops(STOPS, rotated).map((s) => s.id)).not.toContain(
			"far-east",
		);
	});
});

describe("hidden active stop", () => {
	const filtered = project(STOPS.filter((stop) => stop.id !== "east-gate"));
	const lastKnownCoordinate = [100, 10] as const;

	it("continues from the last known position of a filtered-out stop", () => {
		const state = {
			stops: filtered,
			view,
			activeId: "east-gate",
			lastKnownCoordinate,
		};
		expect(resolveOrigin(state)).toMatchObject({
			kind: "last-position",
			id: "east-gate",
			point: [300, 140],
		});
		expect(targetOf(moveInDirection({...state, direction: "right"}))).toBe(
			"far-east",
		);
		expect(targetOf(moveInDirection({...state, direction: "left"}))).toBe(
			"central",
		);
		// north-hill is 46° off the up axis from here
		expect(targetOf(moveInDirection({...state, direction: "up"}))).toBe(
			"empty",
		);
	});

	it("recovers to the nearest visible stop", () => {
		const result = nearestStop({
			stops: filtered,
			view,
			activeId: "east-gate",
			lastKnownCoordinate,
		});
		expect(result).toMatchObject({
			type: "nearest",
			target: {id: "far-east"},
			compass: "east",
			origin: {kind: "last-position"},
		});
	});

	it("starts from the view centre when nothing was active", () => {
		const state = {stops: project(), view, activeId: null};
		expect(resolveOrigin(state)).toMatchObject({
			kind: "view-center",
			point: [200, 150],
			coordinate: [0, 0],
		});
		// central sits under the centre: it has no direction, but is nearest
		expect(targetOf(moveInDirection({...state, direction: "right"}))).toBe(
			"east-gate",
		);
		expect(nearestStop(state)).toMatchObject({
			target: {id: "central"},
			distance: 0,
			compass: null,
		});
	});

	it("finds the nearest neighbour outside the active stack", () => {
		expect(
			nearestStop({stops: project(), view, activeId: "market-b"}),
		).toMatchObject({target: {id: "central"}});
		expect(nearestStop({stops: [], view, activeId: null})).toMatchObject({
			type: "none-visible",
		});
	});
});
