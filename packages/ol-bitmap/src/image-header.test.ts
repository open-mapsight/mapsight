import {createCanvas} from "@napi-rs/canvas";
import {describe, expect, it} from "vitest";

import {readRasterHeader} from "./image-header.ts";
import {assertRasterTile} from "./tile-load.ts";

function encode(
	format: "jpeg" | "png" | "webp",
	width: number,
	height: number,
) {
	const canvas = createCanvas(width, height);
	const ctx = canvas.getContext("2d");
	ctx.fillStyle = "#3b82f6";
	ctx.fillRect(0, 0, width, height);
	if (format === "png") {
		return canvas.toBuffer("image/png");
	}
	return canvas.toBuffer(format === "jpeg" ? "image/jpeg" : "image/webp");
}

describe("readRasterHeader", () => {
	it("reads PNG, JPEG, WebP, and GIF dimensions without decoding", () => {
		expect(readRasterHeader(encode("png", 300, 200))).toEqual({
			format: "png",
			width: 300,
			height: 200,
		});
		expect(readRasterHeader(encode("jpeg", 257, 129))).toEqual({
			format: "jpeg",
			width: 257,
			height: 129,
		});
		expect(readRasterHeader(encode("webp", 64, 48))).toEqual({
			format: "webp",
			width: 64,
			height: 48,
		});
		const gif = Buffer.from("GIF89a\x10\x00\x20\x00", "latin1");
		expect(readRasterHeader(gif)).toEqual({
			format: "gif",
			width: 16,
			height: 32,
		});
	});

	it("returns null for data that is not a supported raster image", () => {
		expect(readRasterHeader(Buffer.from("<svg/>"))).toBeNull();
		expect(readRasterHeader(Buffer.alloc(0))).toBeNull();
		expect(readRasterHeader(Buffer.from([0xff, 0xd8, 0xff]))).toBeNull();
	});

	it("rejects tiles whose header declares oversized dimensions", () => {
		const png = Buffer.from(encode("png", 8, 8));
		expect(() => assertRasterTile(png)).not.toThrow();
		png.writeUInt32BE(100_000, 16);
		expect(() => assertRasterTile(png)).toThrow(/exceed 4096px/);
		expect(() => assertRasterTile(new Uint8Array(0))).toThrow(/empty/);
	});
});
