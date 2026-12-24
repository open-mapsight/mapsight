import type {Pixel} from "ol/pixel";

import {ensureNonNullable} from "../internal/nonNullable";

export default function fromPixel([x, y]: Pixel, resolution: number) {
	return [
		ensureNonNullable(x) * resolution,
		ensureNonNullable(y) * -1 * resolution,
	];
}
