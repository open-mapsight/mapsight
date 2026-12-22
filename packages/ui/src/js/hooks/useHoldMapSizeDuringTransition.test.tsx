import {useRef} from "react";

import {cleanup, fireEvent, render, screen} from "@testing-library/react";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import useHoldMapSizeDuringTransition from "./useHoldMapSizeDuringTransition";

const place = {
	type: "Feature",
	id: "place",
	geometry: {type: "Point", coordinates: [0, 0]},
	properties: {},
};
const TOP_LEFT = [0, -0];
let mapSize = [700, 700];
let placeY = 0;
const release = vi.fn();
const target = document.createElement("div");
const controller = {
	getMap: () => ({
		getTargetElement: () => target,
		getSize: () => mapSize,
		// One unit per pixel, y pointing up, the origin at the top left.
		getCoordinateFromPixel: ([x, y]: number[]) => [x, -y!],
		getPixelFromCoordinate: () => [0, placeY],
	}),
	holdSize: vi.fn((_size: number[], _anchor?: number[]) => release),
	startPendingAnimation: vi.fn(),
};

vi.mock("react-redux", () => ({
	useSelector: (selector: () => unknown) => selector(),
}));
vi.mock("../store/selectors", () => ({selectedFeatureSelector: () => place}));
vi.mock("./useMapController", () => ({default: () => controller}));

function setSize(element: HTMLElement, width: number, height: number) {
	Object.defineProperty(element, "offsetWidth", {
		value: width,
		configurable: true,
	});
	Object.defineProperty(element, "offsetHeight", {
		value: height,
		configurable: true,
	});
}
setSize(target, 700, 500);

function Panel({axis, open}: {axis: "x" | "y"; open?: boolean}) {
	const ref = useRef<HTMLDivElement | null>(null);
	useHoldMapSizeDuringTransition(ref, axis, open);
	return open === false ? null : (
		<div
			data-testid="panel"
			ref={(node) => {
				if (node) {
					setSize(node, 300, 200);
				}
				ref.current = node;
			}}
		>
			<button type="button">content</button>
		</div>
	);
}

function transition(type: "run" | "end" | "cancel", element: HTMLElement) {
	fireEvent(element, new Event(`transition${type}`, {bubbles: true}));
}

/** The projected place; the projection leaves rounding noise around zero. */
const PLACE = [expect.closeTo(0), expect.closeTo(0)];

beforeEach(() => {
	vi.useFakeTimers({
		toFake: ["requestAnimationFrame", "cancelAnimationFrame"],
	});
	mapSize = [700, 700];
	placeY = 0;
});
afterEach(() => {
	cleanup();
	vi.useRealTimers();
	vi.clearAllMocks();
});

describe("useHoldMapSizeDuringTransition", () => {
	it.each([
		["x", [1000, 500]],
		["y", [700, 700]],
	] as const)(
		"holds the size without the panel along %s while it transitions",
		(axis, size) => {
			render(<Panel axis={axis} />);
			expect(controller.holdSize).not.toHaveBeenCalled();

			transition("run", screen.getByTestId("panel"));
			expect(controller.holdSize).toHaveBeenCalledExactlyOnceWith(
				size,
				PLACE,
			);
			// A fit requested by the selection starts before the hold.
			expect(controller.startPendingAnimation).toHaveBeenCalledBefore(
				controller.holdSize,
			);
			expect(release).not.toHaveBeenCalled();

			transition("end", screen.getByTestId("panel"));
			expect(release).toHaveBeenCalledOnce();
		},
	);

	it("ignores transitions inside the panel and releases a cancelled one", () => {
		render(<Panel axis="x" />);
		transition("run", screen.getByRole("button"));
		expect(controller.holdSize).not.toHaveBeenCalled();

		transition("run", screen.getByTestId("panel"));
		transition("end", screen.getByRole("button"));
		expect(release).not.toHaveBeenCalled();
		transition("cancel", screen.getByTestId("panel"));
		expect(release).toHaveBeenCalledOnce();
	});

	it("holds from mounting on and releases when no transition follows", () => {
		render(<Panel axis="y" open />);
		expect(controller.holdSize.mock.calls).toEqual([
			[[700, 700]],
			[[700, 700], TOP_LEFT],
		]);
		expect(release).not.toHaveBeenCalled();

		vi.runAllTimers();
		expect(release).toHaveBeenCalledOnce();
	});

	it.each([
		["leaves the map in place for a visible place", 300, 0],
		["moves a hidden place into view", 575, 700],
		["moves the map halfway for a place closer to the sheet", 475, 350],
	])("%s", (_name, y, anchorY) => {
		// 700 px without the 200 px sheet: places belong above 375 px.
		placeY = y;
		render(<Panel axis="y" open />);
		expect(controller.holdSize).toHaveBeenLastCalledWith(
			[700, 700],
			[0, -anchorY],
		);
	});

	it("uses the height the sheet transitions to", () => {
		placeY = 475;
		render(<Panel axis="y" open />);
		const panel = screen.getByTestId("panel");
		// 300 px remain visible: move the place by 250 px of the covered 400 px.
		panel.style.height = "400px";
		transition("run", panel);
		expect(controller.holdSize).toHaveBeenLastCalledWith(
			[700, 700],
			[0, -437.5],
		);

		// The sheet shrinks: only uncover the map.
		mapSize = [700, 300];
		panel.style.height = "200px";
		transition("run", panel);
		expect(controller.holdSize).toHaveBeenLastCalledWith(
			[700, 700],
			TOP_LEFT,
		);
	});

	it("uncovers the map without moving it when the panel unmounts", async () => {
		const {rerender} = render(<Panel axis="y" open />);
		vi.runAllTimers();
		vi.clearAllMocks();

		rerender(<Panel axis="y" open={false} />);
		await Promise.resolve();
		expect(controller.holdSize).toHaveBeenCalledExactlyOnceWith(
			[700, 700],
			TOP_LEFT,
		);
		expect(release).toHaveBeenCalled();
	});

	it("leaves the map alone when the layout changes with the panel", async () => {
		const {unmount} = render(<Panel axis="y" open />);
		vi.runAllTimers();
		vi.clearAllMocks();

		unmount();
		setSize(target, 700, 280);
		await Promise.resolve();
		setSize(target, 700, 500);
		expect(controller.holdSize).not.toHaveBeenCalled();
	});
});
