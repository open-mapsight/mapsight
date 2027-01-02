import {describe, expect, it} from "vitest";

import {svgToDataUrl} from "./svg-data-url.ts";

describe("svgToDataUrl", () => {
	it("keeps quotes, umlauts and characters that have a meaning in a URL", async () => {
		const svg = `<svg xmlns="http://www.w3.org/2000/svg">
	<text fill="#be123c" font-family='Arial'>100 % "Grün" + größer? 駐車場 🅿️</text>
</svg>`;
		const response = await fetch(svgToDataUrl(svg));

		expect(response.headers.get("content-type")).toBe(
			"image/svg+xml;charset=utf-8",
		);
		expect(await response.text()).toBe(svg);
	});

	it("replaces half an emoji, as a Blob does", async () => {
		const svg = "<text>A\uD83D</text>";
		const response = await fetch(svgToDataUrl(svg));

		expect(await response.text()).toBe(await new Blob([svg]).text());
	});
});
