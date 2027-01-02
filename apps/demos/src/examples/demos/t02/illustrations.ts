/**
 * Encodes an inline SVG string as a crisp data URL (great for ImageStaticSource,
 * layerSwitcherPreviewUrl thumbnails, and custom Legend illustrations).
 */
export function svgDataUrl(svg: string): string {
	return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.trim())}`;
}

export function makeTileThumb(
	bg: string,
	roadColor: string,
	accent: string,
	label: string,
): string {
	return svgDataUrl(`
		<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 64">
			<rect width="96" height="64" fill="${bg}"/>
			<path d="M0 44 Q32 24 96 36" fill="none" stroke="${roadColor}" stroke-width="5"/>
			<path d="M24 0 L42 64 M66 0 L58 64" fill="none" stroke="${roadColor}" stroke-width="3"/>
			<rect x="6" y="42" width="84" height="16" rx="4" fill="rgba(15,23,42,0.72)"/>
			<text x="48" y="53" text-anchor="middle" fill="#fff" font-family="sans-serif" font-size="9" font-weight="700">${label}</text>
			<circle cx="48" cy="22" r="5" fill="${accent}" stroke="#fff" stroke-width="1.5"/>
		</svg>
	`);
}

export function makeFloorplanSvg(
	floorLabel: string,
	bg: string,
	rooms: readonly {
		x: number;
		y: number;
		w: number;
		h: number;
		name: string;
		fill: string;
	}[],
): string {
	const rects = rooms
		.map(
			(r) =>
				`<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" rx="8" fill="${r.fill}" stroke="#334155" stroke-width="3"/>` +
				`<text x="${r.x + r.w / 2}" y="${r.y + r.h / 2 + 7}" text-anchor="middle" fill="#0f172a" font-family="sans-serif" font-size="22" font-weight="700">${r.name}</text>`,
		)
		.join("");
	return svgDataUrl(`
		<svg xmlns="http://www.w3.org/2000/svg" width="800" height="520" viewBox="0 0 800 520">
			<rect width="800" height="520" rx="20" fill="${bg}" stroke="#0f172a" stroke-width="6"/>
			<rect x="28" y="28" width="744" height="464" rx="12" fill="none" stroke="#94a3b8" stroke-dasharray="10 6" stroke-width="2"/>
			${rects}
			<rect x="300" y="10" width="200" height="32" rx="16" fill="#0f172a"/>
			<text x="400" y="31" text-anchor="middle" fill="#fff" font-family="sans-serif" font-size="15" font-weight="700">${floorLabel}</text>
		</svg>
	`);
}
