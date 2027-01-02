import "@mapsight/traffic-style/pictograms-fontawesome";

import {renderIconBitmap} from "@mapsight/traffic-style/icon";
import {afterEach, expect, it, vi} from "vitest";

afterEach(() => vi.restoreAllMocks());

it.each([
	["default", 64, 40],
	["small", 41, 28],
	["xsmall", 31, 22],
	["plain", 54, 34],
] as const)(
	"rasterizes both dimensions at pixelRatio 2 for %s",
	async (variant, logicalWidth, logicalHeight) => {
		const drawImage = vi.fn();
		vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
			drawImage,
		} as unknown as CanvasRenderingContext2D);
		vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue(
			"data:image/png;base64,test",
		);
		const loadImage = vi.fn();
		vi.stubGlobal(
			"Image",
			class {
				onload?: () => void;
				set src(src: string) {
					loadImage(src);
					queueMicrotask(() => this.onload?.());
				}
			},
		);
		try {
			const bitmap = await renderIconBitmap({
				pictogram: "fa-restroom+fa-wheelchair",
				variant,
			});
			expect(bitmap).toMatchObject({
				logicalWidth,
				logicalHeight,
				width: logicalWidth * 2,
				height: logicalHeight * 2,
				pixelRatio: 2,
			});
			expect(drawImage).toHaveBeenCalledWith(
				expect.anything(),
				0,
				0,
				logicalWidth * 2,
				logicalHeight * 2,
			);
			// A strict Content Security Policy blocks `blob:` images.
			expect(loadImage).toHaveBeenCalledExactlyOnceWith(
				expect.stringMatching(/^data:image\/svg\+xml/),
			);
		} finally {
			vi.unstubAllGlobals();
		}
	},
);
