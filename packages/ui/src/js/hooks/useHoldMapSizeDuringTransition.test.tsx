import {useRef} from "react";

import {cleanup, fireEvent, render, screen} from "@testing-library/react";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import slidePanel from "../helpers/slide-panel";
import useHoldMapSizeDuringTransition from "./useHoldMapSizeDuringTransition";

const release = vi.fn();
const stopSlide = vi.fn();
const target = document.createElement("div");
const controller = {
	getMap: () => ({getTargetElement: () => target}),
	holdSize: vi.fn(
		(_size: number[], _anchor: string, _padding?: number[]) => release,
	),
};

vi.mock("./useMapController", () => ({default: () => controller}));
vi.mock("../helpers/slide-panel", async (importOriginal) => ({
	...(await importOriginal<object>()),
	default: vi.fn(() => stopSlide),
}));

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

function Panel({
	side,
	open,
	opening,
}: {
	side: "left" | "bottom";
	open?: boolean;
	opening?: boolean;
}) {
	const ref = useRef<HTMLDivElement | null>(null);
	useHoldMapSizeDuringTransition(ref, side, {opening, mounted: open});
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

beforeEach(() => {
	vi.useFakeTimers({
		toFake: ["requestAnimationFrame", "cancelAnimationFrame"],
	});
});
afterEach(() => {
	cleanup();
	vi.useRealTimers();
	vi.clearAllMocks();
});

describe("useHoldMapSizeDuringTransition", () => {
	it.each([
		["left", [1000, 500], "right", undefined],
		["bottom", [700, 700], "top", undefined],
	] as const)(
		"holds the size without a panel on the %s while it transitions",
		(side, size, anchor, padding) => {
			render(<Panel side={side} />);
			expect(controller.holdSize).not.toHaveBeenCalled();

			transition("run", screen.getByTestId("panel"));
			expect(controller.holdSize).toHaveBeenCalledExactlyOnceWith(
				size,
				anchor,
				padding,
			);
			expect(release).not.toHaveBeenCalled();

			transition("end", screen.getByTestId("panel"));
			expect(release).toHaveBeenCalledOnce();
		},
	);

	it.each([
		["left", {width: "320px"}, "right", undefined],
		["bottom", {height: "320px"}, "top", [0, 0, 320, 0]],
		["bottom", {maxHeight: "240px"}, "top", [0, 0, 240, 0]],
		["bottom", {maxHeight: "0px"}, "top", undefined],
		["bottom", {maxHeight: "50%"}, "top", undefined],
	] as const)(
		"on the %s, tells for %o how much of the map will be covered",
		(side, keyframe, anchor, padding) => {
			render(<Panel side={side} />);
			const panel = screen.getByTestId("panel");
			panel.getAnimations = () =>
				[
					{
						transitionProperty: "any",
						effect: {getKeyframes: () => [{}, keyframe]},
					},
				] as unknown as Animation[];

			transition("run", panel);
			expect(controller.holdSize).toHaveBeenCalledExactlyOnceWith(
				expect.anything(),
				anchor,
				padding,
			);
		},
	);

	it("ignores transitions inside the panel and releases a cancelled one", () => {
		render(<Panel side="left" />);
		transition("run", screen.getByRole("button"));
		expect(controller.holdSize).not.toHaveBeenCalled();

		transition("run", screen.getByTestId("panel"));
		transition("end", screen.getByRole("button"));
		expect(release).not.toHaveBeenCalled();
		transition("cancel", screen.getByTestId("panel"));
		expect(release).toHaveBeenCalledOnce();
	});

	it("slides the panel while the map is held", () => {
		const {unmount} = render(<Panel side="left" />);
		const panel = screen.getByTestId("panel");
		transition("run", panel);
		expect(slidePanel).toHaveBeenCalledExactlyOnceWith(panel, "left", null);
		// Afterwards, since the slide changes the size of the map's container.
		expect(vi.mocked(slidePanel)).toHaveBeenCalledAfter(
			controller.holdSize,
		);
		expect(stopSlide).not.toHaveBeenCalled();

		// Before the map takes its size from the container again.
		transition("cancel", panel);
		expect(stopSlide).toHaveBeenCalledOnce();
		expect(stopSlide).toHaveBeenCalledBefore(release);

		transition("run", panel);
		vi.clearAllMocks();
		unmount();
		expect(stopSlide).toHaveBeenCalledBefore(release);
	});

	it("holds from mounting on and releases when no transition follows", () => {
		render(<Panel side="bottom" open />);
		expect(controller.holdSize).toHaveBeenCalledExactlyOnceWith(
			[700, 700],
			"top",
			undefined,
		);
		expect(release).not.toHaveBeenCalled();

		vi.runAllTimers();
		expect(release).toHaveBeenCalledOnce();
	});

	it("holds an opening panel until its transition takes over", () => {
		const {rerender} = render(<Panel side="left" />);
		rerender(<Panel side="left" opening />);
		expect(controller.holdSize).toHaveBeenCalledExactlyOnceWith(
			[1000, 500],
			"right",
			undefined,
		);
		vi.runAllTimers();
		expect(release).not.toHaveBeenCalled();

		const panel = screen.getByTestId("panel");
		const transitions = [
			{transitionProperty: "width", finished: new Promise(() => {})},
		];
		panel.getAnimations = () => transitions as unknown as Animation[];
		rerender(<Panel side="left" />);
		vi.runAllTimers();
		expect(release).not.toHaveBeenCalled();

		transition("run", panel);
		expect(controller.holdSize).toHaveBeenCalledTimes(2);
		transition("end", panel);
		expect(release).toHaveBeenCalledOnce();
	});

	it("releases an opening panel that does not transition", () => {
		const {rerender} = render(<Panel side="bottom" opening open={false} />);
		expect(controller.holdSize).toHaveBeenCalledExactlyOnceWith(
			[700, 500],
			"top",
			undefined,
		);
		rerender(<Panel side="bottom" open={false} />);
		expect(release).not.toHaveBeenCalled();
		vi.runAllTimers();
		expect(release).toHaveBeenCalledOnce();
	});

	it("uncovers the map without moving it when the panel unmounts", async () => {
		const {rerender} = render(<Panel side="bottom" open />);
		vi.runAllTimers();
		vi.clearAllMocks();

		rerender(<Panel side="bottom" open={false} />);
		await Promise.resolve();
		expect(controller.holdSize).toHaveBeenCalledExactlyOnceWith(
			[700, 500],
			"top",
			undefined,
		);
		expect(release).toHaveBeenCalled();
	});

	it("leaves the map alone when the layout changes with the panel", async () => {
		const {unmount} = render(<Panel side="bottom" open />);
		vi.runAllTimers();
		vi.clearAllMocks();

		unmount();
		setSize(target, 700, 280);
		await Promise.resolve();
		setSize(target, 700, 500);
		expect(controller.holdSize).not.toHaveBeenCalled();
	});
});
