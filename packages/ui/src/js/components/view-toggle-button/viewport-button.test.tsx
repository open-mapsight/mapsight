import {act, cleanup, render} from "@testing-library/react";
import {afterEach, beforeEach, expect, it, vi} from "vitest";

import ViewportViewToggleButton from "./viewport-button";

vi.mock("./index", () => ({default: () => <button type="button" />}));

type Entry = {
	boundingClientRect: {top: number};
	rootBounds: {bottom: number} | null;
};

let notify: (entry: Entry) => void;

beforeEach(() => {
	vi.stubGlobal(
		"IntersectionObserver",
		class {
			observe = vi.fn();
			disconnect = vi.fn();
			constructor(callback: (entries: Entry[]) => void) {
				notify = (entry) => callback([entry]);
			}
		},
	);
});

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});

it("stops the button at the end of the instance", () => {
	const {container} = render(<ViewportViewToggleButton />);
	const isStopped = (top: number, bottom: number | null = 800) => {
		act(() =>
			notify({
				boundingClientRect: {top},
				rootBounds: bottom === null ? null : {bottom},
			}),
		);
		return (
			container.querySelector(".ms3-viewport-button-end--reached") !==
			null
		);
	};

	expect(isStopped(1200)).toBe(false);
	expect(isStopped(700)).toBe(true);
	// Scrolled past the whole instance.
	expect(isStopped(-50)).toBe(true);
	expect(isStopped(1200)).toBe(false);
	// Cross-origin frames do not report the size of the root.
	expect(isStopped(window.innerHeight - 1, null)).toBe(true);
});
