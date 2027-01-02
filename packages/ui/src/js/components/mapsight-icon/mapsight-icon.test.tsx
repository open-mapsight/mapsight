import "@mapsight/traffic-style/pictograms-fontawesome";

import {renderToString} from "react-dom/server";

import {cleanup, fireEvent, render} from "@testing-library/react";
import {afterEach, describe, expect, it, vi} from "vitest";

import MapsightIcon from "./mapsight-icon";

afterEach(cleanup);

describe("MapsightIcon", () => {
	it("renders a composable id as an SVG data URL on the first paint", () => {
		const {container} = render(
			<MapsightIcon id="museum/#be123c/#ffffff" />,
		);
		const img = container.querySelector("img");

		expect(img).toBeInstanceOf(HTMLImageElement);
		expect(img?.getAttribute("src") ?? "").toContain(
			"data:image/svg+xml;charset=utf-8,",
		);
		expect(img?.getAttribute("width")).toBe("40");
		expect(img?.getAttribute("height")).toBe("40");
	});

	it("renders a sprite id as a PNG from imagesUrl", () => {
		const {container} = render(<MapsightIcon id="baustelle" />);
		const img = container.querySelector("img");

		expect(img?.getAttribute("src")).toBe(
			"/images/mapsight-icons/baustelle-plain.png",
		);
	});

	it("composes a sign border override while preserving its original face and symbol", () => {
		const {container} = render(<MapsightIcon id="baustelle///#2266cc" />);
		const src = container.querySelector("img")?.getAttribute("src") ?? "";
		expect(src).toContain("data:image/svg+xml;charset=utf-8,");
		const svg = decodeURIComponent(src.split(",")[1]!);
		expect(svg).toContain('stroke="#2266cc"');
		expect(svg).toContain('fill="#fff"');
		expect(svg).toContain('fill="#000"');
	});

	it("composes a colored custom pictogram id instead of a slashed sprite URL", () => {
		const {container} = render(<MapsightIcon id="my-poi/#035799" />);
		const src = container.querySelector("img")?.getAttribute("src") ?? "";

		expect(src).toContain("data:image/svg+xml;charset=utf-8,");
		expect(src).not.toContain("-plain.png");
		expect(src).not.toContain("my-poi/");
	});

	it("renders compact 1–2 character labels as SVG, not PNGs", () => {
		for (const id of ["10", "P2", "t"]) {
			const {container} = render(<MapsightIcon id={id} />);
			const src =
				container.querySelector("img")?.getAttribute("src") ?? "";
			expect(src, id).toContain("data:image/svg+xml;charset=utf-8,");
			expect(src, id).not.toContain("-plain.png");
		}
	});

	it("draws a plain pictogram in the text colour only on request", () => {
		const {container, rerender} = render(
			<MapsightIcon id="museum" height={20} inheritColor />,
		);
		const svg = container.querySelector("svg");
		expect(svg?.innerHTML).toContain("currentColor");
		expect(svg?.getAttribute("height")).toBe("20");
		expect(svg?.getAttribute("aria-hidden")).toBe("true");

		rerender(<MapsightIcon id="museum/#be123c" inheritColor />);
		expect(container.querySelector("svg")).toBeNull();
		expect(container.querySelector("img")).toBeTruthy();

		rerender(<MapsightIcon id="museum" />);
		expect(container.querySelector("svg")).toBeNull();
	});

	it("renders nothing without an id", () => {
		const {container} = render(<MapsightIcon id={undefined} />);
		expect(container.querySelector("img")).toBeNull();
	});
});

describe("an icon image that cannot be loaded", () => {
	afterEach(() => {
		vi.restoreAllMocks();
		vi.unstubAllEnvs();
	});

	const srcOf = (container: Element) =>
		container.querySelector("img")?.getAttribute("src");

	it("is replaced by the default marker, like on the map", () => {
		const marker = srcOf(render(<MapsightIcon id="marker" />).container);
		const {container} = render(
			<MapsightIcon id="my-missing-icon" className="icon" width={20} />,
		);
		fireEvent.error(container.querySelector("img")!);

		const img = container.querySelector("img");
		expect(srcOf(container)).toBe(marker);
		expect(img?.hasAttribute("srcset")).toBe(false);
		expect(img?.className).toBe("icon");
		expect(img?.getAttribute("width")).toBe("20");
		expect(img?.getAttribute("alt")).toBe("");
	});

	it("is composed if the icon is known", () => {
		const {container} = render(<MapsightIcon id="baustelle" />);
		fireEvent.error(container.querySelector("img")!);
		expect(srcOf(container)).toBe(
			srcOf(render(<MapsightIcon id="baustelle/" />).container),
		);
	});

	it("does not affect the next id", () => {
		const {container, rerender} = render(
			<MapsightIcon id="my-missing-icon" />,
		);
		fireEvent.error(container.querySelector("img")!);
		rerender(<MapsightIcon id="my-own-icon" />);
		expect(srcOf(container)).toBe(
			"/images/mapsight-icons/my-own-icon-plain.png",
		);
	});

	it("is replaced even if it failed before hydration", () => {
		const icon = <MapsightIcon id="my-missing-icon" />;
		const container = document.createElement("div");
		container.innerHTML = renderToString(icon);
		Object.defineProperty(container.querySelector("img"), "complete", {
			value: true,
		});

		render(icon, {container, hydrate: true});
		expect(srcOf(container)).toContain("data:image/svg+xml");
	});

	it("gives one warning per image in development only", () => {
		const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
		const fail = (id: string) => {
			const {container} = render(<MapsightIcon id={id} />);
			fireEvent.error(container.querySelector("img")!);
		};

		fail("my-reported-icon");
		expect(warn).not.toHaveBeenCalled();

		vi.stubEnv("NODE_ENV", "development");
		fail("my-reported-icon");
		fail("my-reported-icon");
		expect(warn).toHaveBeenCalledOnce();
		expect(warn.mock.calls[0]?.[0]).toBe(
			'[mapsight] The icon "my-reported-icon" could not be loaded from /images/mapsight-icons/my-reported-icon-plain.png. Check the mapsightIconId of the feature and the imagesUrl of the site config.',
		);
	});
});

it("keeps a wide icon proportional with default and one-sided size overrides", () => {
	for (const [props, width, height] of [
		[{}, (40 * 54) / 34, 40],
		[{height: 34}, 54, 34],
		[{width: 54}, 54, 34],
	] as const) {
		const {container} = render(
			<MapsightIcon id="fa-restroom+fa-wheelchair" {...props} />,
		);
		const image = container.querySelector("img");
		expect(Number(image?.getAttribute("width"))).toBeCloseTo(width);
		expect(Number(image?.getAttribute("height"))).toBeCloseTo(height);
		expect(image?.getAttribute("src")).toContain("data:image/svg+xml");
	}
});

it("uses registered custom compositions even without colors in the id", async () => {
	const {registerPictograms} =
		await import("@mapsight/traffic-style/pictograms");
	const glyph = {
		viewBox: "0 0 10 10",
		markup: '<path d="M0 0h10v10H0z"/>',
		source: "traffic-style" as const,
	};
	registerPictograms([
		{
			id: "host-wide",
			source: "traffic-style",
			composition: {layout: "horizontal", glyphs: [glyph, glyph]},
		},
	]);
	const {container} = render(<MapsightIcon id="host-wide" height={34} />);
	expect(container.querySelector("img")?.getAttribute("width")).toBe("54");
});
