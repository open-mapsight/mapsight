export function fitViewport(size: [number, number], padding?: number[]) {
	const [top = 0, right = 0, bottom = 0, left = 0] = padding ?? [];
	const width = size[0] - left - right;
	const height = size[1] - top - bottom;
	if (width <= 0 || height <= 0) return;
	return {width, height, top, right, bottom, left};
}
