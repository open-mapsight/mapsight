import {useRef} from "react";

import {act, cleanup, render, screen} from "@testing-library/react";
import {afterEach, beforeEach, describe, expect, it} from "vitest";

import useVisualViewportFit from "./useVisualViewportFit";

/** jsdom has no visual viewport; this one only has what the hook reads. */
class FakeVisualViewport extends EventTarget {
	offsetTop = 0;
	height = 800;
	scale = 1;

	set(
		values: Partial<
			Pick<FakeVisualViewport, "offsetTop" | "height" | "scale">
		>,
	) {
		Object.assign(this, values);
		this.dispatchEvent(new Event("resize"));
	}
}

function Harness({active}: {active: boolean}) {
	const ref = useRef<HTMLDivElement>(null);
	useVisualViewportFit(ref, active);
	return <div ref={ref} data-testid="target" />;
}

const vars = (element: HTMLElement) => [
	element.style.getPropertyValue("--ms3-visual-viewport-top"),
	element.style.getPropertyValue("--ms3-visual-viewport-height"),
];

describe("useVisualViewportFit", () => {
	let viewport: FakeVisualViewport;
	const original = Object.getOwnPropertyDescriptor(window, "visualViewport");

	beforeEach(() => {
		viewport = new FakeVisualViewport();
		Object.defineProperty(window, "visualViewport", {
			configurable: true,
			value: viewport,
		});
	});

	afterEach(() => {
		cleanup();
		if (original) {
			Object.defineProperty(window, "visualViewport", original);
		} else {
			Reflect.deleteProperty(window, "visualViewport");
		}
	});

	it("writes the visible area while active and follows the keyboard", () => {
		render(<Harness active />);
		const target = screen.getByTestId("target");
		expect(vars(target)).toEqual(["0px", "800px"]);

		act(() => viewport.set({height: 460, offsetTop: 120}));
		expect(vars(target)).toEqual(["120px", "460px"]);

		act(() => {
			viewport.offsetTop = 40;
			viewport.dispatchEvent(new Event("scroll"));
		});
		expect(vars(target)).toEqual(["40px", "460px"]);
	});

	it("lets go during pinch zoom", () => {
		render(<Harness active />);
		const target = screen.getByTestId("target");

		act(() => viewport.set({scale: 2}));
		expect(vars(target)).toEqual(["", ""]);

		act(() => viewport.set({scale: 1}));
		expect(vars(target)).toEqual(["0px", "800px"]);
	});

	it("writes nothing while inactive and clears when it stops", () => {
		const {rerender} = render(<Harness active={false} />);
		const target = screen.getByTestId("target");
		expect(vars(target)).toEqual(["", ""]);

		rerender(<Harness active />);
		expect(vars(target)).toEqual(["0px", "800px"]);

		rerender(<Harness active={false} />);
		expect(vars(target)).toEqual(["", ""]);
		act(() => viewport.set({height: 300}));
		expect(vars(target)).toEqual(["", ""]);
	});
});
