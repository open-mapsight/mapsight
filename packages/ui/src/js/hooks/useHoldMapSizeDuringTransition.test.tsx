import {useRef} from "react";

import {cleanup, fireEvent, render, screen} from "@testing-library/react";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import useHoldMapSizeDuringTransition from "./useHoldMapSizeDuringTransition";

const release = vi.fn();
const target = document.createElement("div");
const controller = {
	getMap: () => ({getTargetElement: () => target}),
	holdSize: vi.fn((_size: number[], _anchor: string) => release),
};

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

function Panel({side, open}: {side: "left" | "bottom"; open?: boolean}) {
	const ref = useRef<HTMLDivElement | null>(null);
	useHoldMapSizeDuringTransition(ref, side, open);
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
		["left", [1000, 500], "right"],
		["bottom", [700, 700], "top"],
	] as const)(
		"holds the size without a panel on the %s while it transitions",
		(side, size, anchor) => {
			render(<Panel side={side} />);
			expect(controller.holdSize).not.toHaveBeenCalled();

			transition("run", screen.getByTestId("panel"));
			expect(controller.holdSize).toHaveBeenCalledExactlyOnceWith(
				size,
				anchor,
			);
			expect(release).not.toHaveBeenCalled();

			transition("end", screen.getByTestId("panel"));
			expect(release).toHaveBeenCalledOnce();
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

	it("holds from mounting on and releases when no transition follows", () => {
		render(<Panel side="bottom" open />);
		expect(controller.holdSize).toHaveBeenCalledExactlyOnceWith(
			[700, 700],
			"top",
		);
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
			[700, 700],
			"top",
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
