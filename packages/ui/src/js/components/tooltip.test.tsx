import {act, cleanup, fireEvent, render, screen} from "@testing-library/react";
import {afterEach, describe, expect, it, vi} from "vitest";

import Tooltip from "./tooltip";

afterEach(cleanup);

describe("Tooltip", () => {
	it("shows the tooltip text on hover", async () => {
		render(
			<Tooltip text="Share this place" className="demo-tooltip">
				<button type="button" aria-label="Share this place" />
			</Tooltip>,
		);

		const trigger = screen.getByRole("button", {name: "Share this place"});
		expect(trigger.getAttribute("title")).toBeNull();
		expect(screen.queryByRole("tooltip")).toBeNull();

		fireEvent.pointerMove(document.body, {pointerType: "mouse"});
		fireEvent.pointerEnter(trigger, {pointerType: "mouse"});

		const tooltip = await screen.findByRole("tooltip", {
			name: "Share this place",
		});
		expect(tooltip.className).toContain("demo-tooltip");
	});

	it("defaults to the structural control-tooltip class", async () => {
		render(
			<Tooltip text="Zoom in">
				<button type="button" aria-label="Zoom in" />
			</Tooltip>,
		);

		const trigger = screen.getByRole("button", {name: "Zoom in"});
		fireEvent.pointerMove(document.body, {pointerType: "mouse"});
		fireEvent.pointerEnter(trigger, {pointerType: "mouse"});

		expect(
			(await screen.findByRole("tooltip", {name: "Zoom in"})).className,
		).toContain("ms3-control-tooltip");
	});

	it("shows the tooltip text on focus and keeps the name on the control", async () => {
		render(
			<Tooltip text="Zoom in">
				<button type="button" aria-label="Zoom in" />
			</Tooltip>,
		);

		const trigger = screen.getByRole("button", {name: "Zoom in"});
		// React Aria only opens on keyboard focus, not programmatic mouse-style focus.
		fireEvent.keyDown(document.body, {key: "Tab"});
		trigger.focus();

		expect(
			await screen.findByRole("tooltip", {name: "Zoom in"}),
		).toBeTruthy();
		expect(screen.getByRole("button", {name: "Zoom in"})).toBe(trigger);
		expect(trigger.getAttribute("title")).toBeNull();
	});

	it("dismisses on Escape", async () => {
		render(
			<Tooltip text="Zoom in">
				<button type="button" aria-label="Zoom in" />
			</Tooltip>,
		);

		const trigger = screen.getByRole("button", {name: "Zoom in"});
		fireEvent.pointerMove(document.body, {pointerType: "mouse"});
		fireEvent.pointerEnter(trigger, {pointerType: "mouse"});
		await screen.findByRole("tooltip", {name: "Zoom in"});

		fireEvent.keyDown(trigger, {key: "Escape"});
		expect(screen.queryByRole("tooltip")).toBeNull();
	});

	it("keeps the trigger's own ref attached across renders", () => {
		const ref = vi.fn();
		const tooltip = (text: string) => (
			<Tooltip text={text}>
				<button type="button" aria-label="Zoom in" ref={ref} />
			</Tooltip>
		);
		const {rerender, unmount} = render(tooltip("Zoom in"));
		const trigger = screen.getByRole("button", {name: "Zoom in"});
		rerender(tooltip("Zoom in further"));
		expect(ref.mock.calls).toEqual([[trigger]]);
		unmount();
		expect(ref.mock.calls).toEqual([[trigger], [null]]);
	});
});

it("stays open while the pointer moves from the trigger onto the tooltip", () => {
	vi.useFakeTimers();
	try {
		render(
			<Tooltip text="Zoom in">
				<button type="button" aria-label="Zoom in" />
			</Tooltip>,
		);
		const trigger = screen.getByRole("button", {name: "Zoom in"});
		fireEvent.pointerMove(document.body, {pointerType: "mouse"});
		fireEvent.pointerEnter(trigger, {pointerType: "mouse"});
		void act(() => vi.advanceTimersByTime(350));
		const tooltip = screen.getByRole("tooltip");
		fireEvent.pointerLeave(trigger, {pointerType: "mouse"});
		fireEvent.pointerEnter(tooltip, {pointerType: "mouse"});
		void act(() => vi.advanceTimersByTime(1000));
		expect(screen.getByRole("tooltip")).toBe(tooltip);
		fireEvent.keyDown(document.body, {key: "Escape"});
		expect(screen.queryByRole("tooltip")).toBeNull();
	} finally {
		vi.useRealTimers();
	}
});
