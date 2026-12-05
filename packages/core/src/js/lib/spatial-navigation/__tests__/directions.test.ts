import {describe, expect, it} from "vitest";

import {
	NORTH_UP_CARDINAL,
	bearingBetween,
	bearingOfScreenVector,
	compassPoint,
	isNorthUp,
	normalizeAngle,
	resolveDirectionVector,
	screenDirectionForKey,
	screenVector,
	screenVectorForBearing,
} from "@/lib/spatial-navigation/directions";

const DEG = Math.PI / 180;

function expectVector(actual: readonly number[], expected: readonly number[]) {
	expect(actual[0]).toBeCloseTo(expected[0]!, 9);
	expect(actual[1]).toBeCloseTo(expected[1]!, 9);
}

describe("screen directions", () => {
	it("maps arrow keys to screen directions and nothing else", () => {
		expect(screenDirectionForKey("ArrowUp")).toBe("up");
		expect(screenDirectionForKey("ArrowRight")).toBe("right");
		expect(screenDirectionForKey("ArrowDown")).toBe("down");
		expect(screenDirectionForKey("ArrowLeft")).toBe("left");
		expect(screenDirectionForKey("Enter")).toBeUndefined();
		expect(screenDirectionForKey("PageDown")).toBeUndefined();
	});

	it("uses screen axes (y grows downwards)", () => {
		expect(screenVector("up")).toEqual([0, -1]);
		expect(screenVector("right")).toEqual([1, 0]);
		expect(screenVector("down")).toEqual([0, 1]);
		expect(screenVector("left")).toEqual([-1, 0]);
		expect(NORTH_UP_CARDINAL.right).toBe("east");
	});
});

describe("compass and rotation", () => {
	it("projects compass bearings into screen space for a rotated view", () => {
		expectVector(screenVectorForBearing(0, 0), [0, -1]);
		expectVector(screenVectorForBearing(90 * DEG, 0), [1, 0]);
		// rotated 90° clockwise: north points right, east points down
		expectVector(screenVectorForBearing(0, 90 * DEG), [1, 0]);
		expectVector(screenVectorForBearing(90 * DEG, 90 * DEG), [0, 1]);
		// rotated 180°: north points down
		expectVector(screenVectorForBearing(0, Math.PI), [0, 1]);
	});

	it("names the compass bearing of a screen direction", () => {
		expect(bearingOfScreenVector(screenVector("up"), 0)).toBeCloseTo(0, 9);
		expect(
			compassPoint(bearingOfScreenVector(screenVector("up"), 90 * DEG)),
		).toBe("west");
		expect(
			compassPoint(
				bearingOfScreenVector(screenVector("right"), 90 * DEG),
			),
		).toBe("north");
		expect(
			compassPoint(
				bearingOfScreenVector(screenVector("right"), 30 * DEG),
			),
		).toBe("north-east");
		expect(
			// rotated 45° counter-clockwise: north points up-left, so down is south-west
			compassPoint(
				bearingOfScreenVector(screenVector("down"), -45 * DEG),
			),
		).toBe("south-west");
	});

	it("rounds bearings to eight winds", () => {
		expect(compassPoint(0)).toBe("north");
		expect(compassPoint(22 * DEG)).toBe("north");
		expect(compassPoint(23 * DEG)).toBe("north-east");
		expect(compassPoint(90 * DEG)).toBe("east");
		expect(compassPoint(200 * DEG)).toBe("south");
		expect(compassPoint(250 * DEG)).toBe("west");
		expect(compassPoint(340 * DEG)).toBe("north");
		expect(compassPoint(-30 * DEG)).toBe("north-west");
		expect(compassPoint(720 * DEG)).toBe("north");
	});

	it("measures bearings between map coordinates", () => {
		expect(bearingBetween([0, 0], [0, 10])).toBeCloseTo(0, 9);
		expect(bearingBetween([0, 0], [10, 0])).toBeCloseTo(90 * DEG, 9);
		expect(bearingBetween([0, 0], [0, -10])).toBeCloseTo(180 * DEG, 9);
		expect(bearingBetween([5, 5], [-5, 5])).toBeCloseTo(270 * DEG, 9);
	});

	it("detects north-up views", () => {
		expect(isNorthUp(0)).toBe(true);
		expect(isNorthUp(2 * Math.PI)).toBe(true);
		expect(isNorthUp(-0.001)).toBe(true);
		expect(isNorthUp(0.2)).toBe(false);
		expect(normalizeAngle(-Math.PI / 2)).toBeCloseTo(1.5 * Math.PI, 9);
	});
});

describe("resolveDirectionVector", () => {
	it("keeps screen directions independent of rotation", () => {
		expectVector(resolveDirectionVector("right", 1.2), [1, 0]);
	});

	it("follows the map for cardinal requests", () => {
		expectVector(resolveDirectionVector({cardinal: "east"}, 0), [1, 0]);
		expectVector(
			resolveDirectionVector({cardinal: "east"}, 90 * DEG),
			[0, 1],
		);
	});

	it("normalizes custom vectors and rejects zero vectors", () => {
		expectVector(resolveDirectionVector({vector: [3, 4]}, 0), [0.6, 0.8]);
		expect(() => resolveDirectionVector({vector: [0, 0]}, 0)).toThrow(
			RangeError,
		);
	});
});
