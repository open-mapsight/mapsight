import type ImageTile from "ol/ImageTile.js";
import type Tile from "ol/Tile.js";

import {readRasterHeader} from "./image-header.ts";

/** Largest tile response body accepted, in bytes. */
export const MAX_TILE_BYTES = 8 * 1024 * 1024;
/** Largest tile width or height accepted, in pixels. */
export const MAX_TILE_DIMENSION = 4096;

const RASTER_CONTENT_TYPES = new Set([
	"image/gif",
	"image/jpeg",
	"image/jpg",
	"image/pjpeg",
	"image/png",
	"image/webp",
	"image/x-png",
]);

async function readTileBody(
	response: Response,
): Promise<Uint8Array<ArrayBuffer>> {
	const declared = Number(response.headers.get("content-length") ?? "");
	if (Number.isFinite(declared) && declared > MAX_TILE_BYTES) {
		throw new Error(`tile response exceeds ${MAX_TILE_BYTES} bytes`);
	}
	if (!response.body) {
		return new Uint8Array(0);
	}
	const chunks: Uint8Array[] = [];
	let total = 0;
	const reader = response.body.getReader();
	for (;;) {
		const {done, value} = await reader.read();
		if (done) {
			break;
		}
		total += value.byteLength;
		if (total > MAX_TILE_BYTES) {
			await reader.cancel();
			throw new Error(`tile response exceeds ${MAX_TILE_BYTES} bytes`);
		}
		chunks.push(value);
	}
	const body = new Uint8Array(total);
	let offset = 0;
	for (const chunk of chunks) {
		body.set(chunk, offset);
		offset += chunk.byteLength;
	}
	return body;
}

/** Reject tiles that are not a supported raster image within the size limits. */
export function assertRasterTile(body: Uint8Array): void {
	if (body.byteLength === 0) {
		throw new Error("empty tile response");
	}
	const header = readRasterHeader(body);
	if (!header) {
		throw new Error("tile is not a PNG, JPEG, GIF, or WebP image");
	}
	if (
		header.width < 1 ||
		header.height < 1 ||
		header.width > MAX_TILE_DIMENSION ||
		header.height > MAX_TILE_DIMENSION
	) {
		throw new Error(
			`tile dimensions ${header.width}×${header.height} exceed ${MAX_TILE_DIMENSION}px`,
		);
	}
}

type TileCanvas = {
	dispatchEvent: (event: Event) => boolean;
	getContext: (id: "2d") => CanvasRenderingContext2D | null;
	height: number;
	width: number;
};

export type XyzTileLoadOptions = {
	getSignal?: () => AbortSignal | undefined;
	/** Called when a tile load starts; every start ends in onTileLoad or onTileError. */
	onTileStart?: () => void;
	onTileError?: (error: Error) => void;
	onTileLoad?: () => void;
};

/**
 * Worker-path XYZ loader with an explicit User-Agent.
 * Does not patch global `fetch`.
 */
export function createXyzTileLoadFunction(
	userAgent: string,
	options: XyzTileLoadOptions = {},
) {
	return (tile: Tile, src: string) => {
		const imageTile = tile as ImageTile;
		const crossOrigin = imageTile.getCrossOrigin();
		let mode: RequestMode = "same-origin";
		let credentials: RequestCredentials = "same-origin";
		if (crossOrigin === "anonymous" || crossOrigin === "") {
			mode = "cors";
			credentials = "omit";
		} else if (crossOrigin === "use-credentials") {
			mode = "cors";
			credentials = "include";
		}

		const signal = options.getSignal?.();
		options.onTileStart?.();
		void fetch(src, {
			mode,
			credentials,
			headers: {"user-agent": userAgent},
			referrerPolicy: imageTile.getReferrerPolicy(),
			...(signal ? {signal} : {}),
		})
			.then((response) => {
				if (!response.ok) {
					throw new Error(`HTTP ${response.status}`);
				}
				const contentType = (response.headers.get("content-type") ?? "")
					.split(";")[0]
					?.trim()
					.toLowerCase();
				if (!contentType || !RASTER_CONTENT_TYPES.has(contentType)) {
					throw new Error(
						`unexpected content-type ${contentType || "(missing)"}`,
					);
				}
				return readTileBody(response);
			})
			.then((body) => {
				assertRasterTile(body);
				return createImageBitmap(new Blob([body]));
			})
			.then((imageBitmap) => {
				const canvas = imageTile.getImage() as unknown as TileCanvas;
				canvas.width = imageBitmap.width;
				canvas.height = imageBitmap.height;
				const context = canvas.getContext("2d");
				if (!context) {
					throw new Error(
						"tile canvas getContext('2d') returned null",
					);
				}
				context.drawImage(imageBitmap, 0, 0);
				if (
					"close" in imageBitmap &&
					typeof imageBitmap.close === "function"
				) {
					imageBitmap.close();
				}
				options.onTileLoad?.();
				canvas.dispatchEvent(new Event("load"));
			})
			.catch((error: unknown) => {
				options.onTileError?.(
					error instanceof Error ? error : new Error(String(error)),
				);
				const canvas = imageTile.getImage() as unknown as TileCanvas;
				canvas.dispatchEvent(new Event("error"));
			});
	};
}
