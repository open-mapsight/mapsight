import View from "ol/View";
import {apply, compose, create} from "ol/transform";

import {describe, expect, it} from "vitest";

import {
	type ViewProjectionState,
	centerPixelForPadding,
	isOnScreen,
	isUsableView,
	projectToScreen,
	screenToMap,
	viewCenterPixel,
} from "@/lib/spatial-navigation/projection";

const base: ViewProjectionState = {
	center: [1171479, 6848253],
	resolution: 2,
	rotation: 0,
	size: [800, 600],
};

/** The transform OpenLayers composes for every rendered frame. */
function olPixel(
	coordinate: [number, number],
	view: ViewProjectionState,
): [number, number] {
	const transform = compose(
		create(),
		view.size[0] / 2,
		view.size[1] / 2,
		1 / view.resolution,
		-1 / view.resolution,
		-view.rotation,
		-view.center[0],
		-view.center[1],
	);
	return apply(transform, [...coordinate]) as [number, number];
}

describe("projectToScreen", () => {
	it("draws the centre at the middle and keeps north up without rotation", () => {
		expect(projectToScreen(base.center, base)).toEqual([400, 300]);
		const [cx, cy] = base.center;
		// one pixel = two map units
		expect(projectToScreen([cx + 20, cy], base)).toEqual([410, 300]);
		expect(projectToScreen([cx, cy + 20], base)).toEqual([400, 290]);
		expect(projectToScreen([cx - 20, cy - 20], base)).toEqual([390, 310]);
	});

	it.each([0, 0.3, Math.PI / 2, -Math.PI / 3, Math.PI, 2.5, -4])(
		"matches the OpenLayers frame transform at rotation %s",
		(rotation) => {
			const view = {...base, rotation};
			for (const offset of [
				[0, 0],
				[150, -40],
				[-333, 271],
				[12.5, 980],
			] as const) {
				const coordinate: [number, number] = [
					base.center[0] + offset[0],
					base.center[1] + offset[1],
				];
				const ours = projectToScreen(coordinate, view);
				const theirs = olPixel(coordinate, view);
				expect(ours[0]).toBeCloseTo(theirs[0], 9);
				expect(ours[1]).toBeCloseTo(theirs[1], 9);
			}
		},
	);

	it("rotates clockwise for positive rotation: north points right at +90°", () => {
		const view = {...base, rotation: Math.PI / 2};
		const [cx, cy] = base.center;
		const north = projectToScreen([cx, cy + 100], view);
		const east = projectToScreen([cx + 100, cy], view);
		expect(north[0]).toBeCloseTo(450, 9);
		expect(north[1]).toBeCloseTo(300, 9);
		expect(east[0]).toBeCloseTo(400, 9);
		expect(east[1]).toBeCloseTo(350, 9);
	});

	it("is inverted by screenToMap", () => {
		const view = {
			...base,
			rotation: 1.234,
			centerPixel: [310, 280] as const,
		};
		for (const pixel of [
			[0, 0],
			[800, 600],
			[123.4, 567.8],
		] as const) {
			const back = projectToScreen(screenToMap(pixel, view), view);
			expect(back[0]).toBeCloseTo(pixel[0], 6);
			expect(back[1]).toBeCloseTo(pixel[1], 6);
		}
	});
});

describe("view padding", () => {
	it("places the user centre at the middle of the padded area like OpenLayers", () => {
		const padding = [40, 0, 120, 200] as const;
		const size = [800, 600] as const;
		expect(centerPixelForPadding(size, padding)).toEqual([500, 260]);
		expect(centerPixelForPadding(size)).toEqual([400, 300]);

		for (const rotation of [0, 0.7, -2]) {
			const olView = new View({
				center: [...base.center],
				resolution: base.resolution,
				rotation,
				padding: [...padding],
			});
			olView.setViewportSize([...size]);
			const rendered = olView.getState();
			const renderedView: ViewProjectionState = {
				center: [rendered.center[0]!, rendered.center[1]!],
				resolution: rendered.resolution,
				rotation: rendered.rotation,
				size,
			};
			const userView: ViewProjectionState = {
				...base,
				rotation,
				size,
				centerPixel: centerPixelForPadding(size, padding),
			};
			const coordinate = [
				base.center[0] + 210,
				base.center[1] - 95,
			] as const;
			const expected = projectToScreen(coordinate, renderedView);
			const actual = projectToScreen(coordinate, userView);
			expect(actual[0]).toBeCloseTo(expected[0], 6);
			expect(actual[1]).toBeCloseTo(expected[1], 6);
		}
	});

	it("defaults the centre pixel to the middle of the viewport", () => {
		expect(viewCenterPixel(base)).toEqual([400, 300]);
	});
});

describe("viewport helpers", () => {
	it("checks visibility with an optional margin", () => {
		expect(isOnScreen([0, 0], [10, 10])).toBe(true);
		expect(isOnScreen([10, 10], [10, 10])).toBe(true);
		expect(isOnScreen([-1, 5], [10, 10])).toBe(false);
		expect(isOnScreen([-1, 5], [10, 10], 2)).toBe(true);
		expect(isOnScreen([5, 13], [10, 10], 2)).toBe(false);
	});

	it("rejects views that cannot project", () => {
		expect(isUsableView(base)).toBe(true);
		expect(isUsableView(null)).toBe(false);
		expect(isUsableView({...base, resolution: 0})).toBe(false);
		expect(isUsableView({...base, size: [0, 600]})).toBe(false);
		expect(isUsableView({...base, center: [Number.NaN, 0]})).toBe(false);
	});
});
