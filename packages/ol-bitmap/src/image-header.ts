/**
 * Read raster image dimensions from file headers without decoding pixels, so
 * oversized or unrecognised tiles are rejected before they reach the native
 * decoder.
 */

export type RasterFormat = "gif" | "jpeg" | "png" | "webp";

export type RasterHeader = {
	format: RasterFormat;
	height: number;
	width: number;
};

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function startsWith(bytes: Uint8Array, prefix: readonly number[]): boolean {
	return (
		bytes.length >= prefix.length &&
		prefix.every((value, index) => bytes[index] === value)
	);
}

function ascii(bytes: Uint8Array, start: number, end: number): string {
	return String.fromCharCode(...bytes.subarray(start, end));
}

function readPng(view: DataView, bytes: Uint8Array): RasterHeader | null {
	if (bytes.length < 24 || ascii(bytes, 12, 16) !== "IHDR") {
		return null;
	}
	return {
		format: "png",
		width: view.getUint32(16),
		height: view.getUint32(20),
	};
}

function readGif(view: DataView, bytes: Uint8Array): RasterHeader | null {
	if (bytes.length < 10) {
		return null;
	}
	return {
		format: "gif",
		width: view.getUint16(6, true),
		height: view.getUint16(8, true),
	};
}

function readJpeg(view: DataView, bytes: Uint8Array): RasterHeader | null {
	let offset = 2;
	while (offset + 4 <= bytes.length) {
		if (bytes[offset] !== 0xff) {
			return null;
		}
		const marker = bytes[offset + 1] as number;
		if (marker === 0xff) {
			offset += 1;
			continue;
		}
		if (
			marker === 0xd8 ||
			marker === 0x01 ||
			(marker >= 0xd0 && marker <= 0xd7)
		) {
			offset += 2;
			continue;
		}
		const length = view.getUint16(offset + 2);
		const isStartOfFrame =
			marker >= 0xc0 &&
			marker <= 0xcf &&
			marker !== 0xc4 &&
			marker !== 0xc8 &&
			marker !== 0xcc;
		if (isStartOfFrame) {
			if (offset + 9 > bytes.length) {
				return null;
			}
			return {
				format: "jpeg",
				height: view.getUint16(offset + 5),
				width: view.getUint16(offset + 7),
			};
		}
		if (length < 2) {
			return null;
		}
		offset += 2 + length;
	}
	return null;
}

function readWebp(view: DataView, bytes: Uint8Array): RasterHeader | null {
	if (bytes.length < 30) {
		return null;
	}
	const chunk = ascii(bytes, 12, 16);
	if (chunk === "VP8X") {
		const width =
			1 +
			((bytes[24] as number) |
				((bytes[25] as number) << 8) |
				((bytes[26] as number) << 16));
		const height =
			1 +
			((bytes[27] as number) |
				((bytes[28] as number) << 8) |
				((bytes[29] as number) << 16));
		return {format: "webp", width, height};
	}
	if (chunk === "VP8 ") {
		if (bytes[23] !== 0x9d || bytes[24] !== 0x01 || bytes[25] !== 0x2a) {
			return null;
		}
		return {
			format: "webp",
			width: view.getUint16(26, true) & 0x3fff,
			height: view.getUint16(28, true) & 0x3fff,
		};
	}
	if (chunk === "VP8L") {
		if (bytes[20] !== 0x2f) {
			return null;
		}
		const bits = view.getUint32(21, true);
		return {
			format: "webp",
			width: (bits & 0x3fff) + 1,
			height: ((bits >>> 14) & 0x3fff) + 1,
		};
	}
	return null;
}

/** Identify a PNG, JPEG, GIF, or WebP image and read its pixel dimensions. */
export function readRasterHeader(bytes: Uint8Array): RasterHeader | null {
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	if (startsWith(bytes, PNG_SIGNATURE)) {
		return readPng(view, bytes);
	}
	if (startsWith(bytes, [0xff, 0xd8, 0xff])) {
		return readJpeg(view, bytes);
	}
	if (bytes.length >= 6 && /^GIF8[79]a$/.test(ascii(bytes, 0, 6))) {
		return readGif(view, bytes);
	}
	if (
		bytes.length >= 12 &&
		ascii(bytes, 0, 4) === "RIFF" &&
		ascii(bytes, 8, 12) === "WEBP"
	) {
		return readWebp(view, bytes);
	}
	return null;
}
