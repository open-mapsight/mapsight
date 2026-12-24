import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import scrollToElementTop from "./scroll-to-element-top";

describe("scrollToElementTop", () => {
	let scrollBy: ReturnType<typeof vi.fn>;
	let reducedMotion = false;

	beforeEach(() => {
		reducedMotion = false;
		scrollBy = vi.fn();
		vi.stubGlobal("scrollBy", scrollBy);
		vi.stubGlobal("matchMedia", () => ({
			get matches() {
				return reducedMotion;
			},
		}));
	});

	afterEach(() => {
		vi.unstubAllGlobals();
		document.body.replaceChildren();
	});

	function mountTarget(top = 240) {
		const el = document.createElement("div");
		el.id = "scroll-target";
		el.getBoundingClientRect = () => ({
			top,
			bottom: top + 40,
			left: 0,
			right: 100,
			width: 100,
			height: 40,
			x: 0,
			y: top,
			toJSON: () => ({}),
		});
		document.body.append(el);
		return el;
	}

	it("uses auto behavior when immediate is true", () => {
		mountTarget(200);
		scrollToElementTop("#scroll-target", 50, true);
		expect(scrollBy).toHaveBeenCalledWith({
			left: 0,
			top: 150,
			behavior: "auto",
		});
	});

	it("uses smooth behavior when immediate is false and motion is not reduced", () => {
		mountTarget(200);
		scrollToElementTop("#scroll-target", 20, false);
		expect(scrollBy).toHaveBeenCalledWith({
			left: 0,
			top: 180,
			behavior: "smooth",
		});
	});

	it("uses instant behavior when immediate is false and prefers-reduced-motion is reduce", () => {
		reducedMotion = true;
		mountTarget(200);
		scrollToElementTop("#scroll-target", 20, false);
		expect(scrollBy).toHaveBeenCalledWith({
			left: 0,
			top: 180,
			behavior: "instant",
		});
	});

	it("does nothing when selector is empty or matches no element", () => {
		scrollToElementTop("");
		scrollToElementTop("#missing");
		expect(scrollBy).not.toHaveBeenCalled();
	});
});
