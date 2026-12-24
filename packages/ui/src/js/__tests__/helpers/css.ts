// Helpers for tests that read compiled Mapsight CSS: a flat declaration list and colour maths
// for contrast checks on `--ms3-*` token values.

export type Declaration = {selector: string; property: string; value: string};

/** Flat list of declarations (media queries are not tracked; order is kept). */
export function declarations(css: string): Declaration[] {
	return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].flatMap(
		([, rawSelector = "", body = ""]) => {
			const selector = rawSelector.trim().replace(/\s+/g, " ");
			return body
				.split(/;(?![^(]*\))/)
				.map((decl) => decl.trim())
				.filter(Boolean)
				.map((decl) => {
					const colon = decl.indexOf(":");
					return {
						selector,
						property: decl.slice(0, colon).trim(),
						value: decl
							.slice(colon + 1)
							.trim()
							.replace(/\s+/g, " "),
					};
				});
		},
	);
}

// --- colour maths ----------------------------------------------------------

export type Rgba = [number, number, number, number];

const named: Record<string, Rgba> = {
	white: [255, 255, 255, 1],
	black: [0, 0, 0, 1],
	transparent: [0, 0, 0, 0],
};

export function parseColor(input: string): Rgba {
	const c = input.trim().toLowerCase();
	if (named[c]) return named[c];
	const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(c);
	if (hex?.[1]) {
		const rawHex = hex[1];
		const h =
			rawHex.length === 3
				? rawHex
						.split("")
						.map((x) => x + x)
						.join("")
				: rawHex;
		const r = parseInt(h.slice(0, 2), 16);
		const g = parseInt(h.slice(2, 4), 16);
		const b = parseInt(h.slice(4, 6), 16);
		return [r, g, b, 1];
	}
	const fn = /^rgba?\((.*)\)$/.exec(c);
	if (fn?.[1] !== undefined) {
		const parts = fn[1].split(/[\s,/]+/).filter(Boolean);
		const alpha =
			parts[3] === undefined
				? 1
				: parts[3].endsWith("%")
					? parseFloat(parts[3]) / 100
					: parseFloat(parts[3]);
		return [+(parts[0] ?? 0), +(parts[1] ?? 0), +(parts[2] ?? 0), alpha];
	}
	const mix = /^color-mix\(in srgb, (.*) ([\d.]+)%, (.*)\)$/.exec(c);
	if (mix?.[1] && mix[2] && mix[3]) {
		// premultiplied interpolation, like browsers
		const a = parseColor(mix[1]);
		const b = parseColor(mix[3]);
		const p = parseFloat(mix[2]) / 100;
		const alpha = a[3] * p + b[3] * (1 - p);
		const channel = (i: 0 | 1 | 2) =>
			alpha === 0 ? 0 : (a[i] * a[3] * p + b[i] * b[3] * (1 - p)) / alpha;
		return [channel(0), channel(1), channel(2), alpha];
	}
	throw new Error(`cannot parse colour: ${input}`);
}

export function over(top: Rgba, bottom: Rgba): Rgba {
	const a = top[3] + bottom[3] * (1 - top[3]);
	const channel = (i: 0 | 1 | 2) =>
		(top[i] * top[3] + bottom[i] * bottom[3] * (1 - top[3])) / a;
	return [channel(0), channel(1), channel(2), a];
}

export function luminance([r, g, b]: Rgba) {
	const lin = (v: number) => {
		const s = v / 255;
		return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
	};
	return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

export function contrast(a: Rgba, b: Rgba) {
	const la = luminance(a);
	const lb = luminance(b);
	const hi = Math.max(la, lb);
	const lo = Math.min(la, lb);
	return (hi + 0.05) / (lo + 0.05);
}

/** Substitutes `var()`s (with fallbacks) from `tokens`, innermost first. */
export function resolve(value: string, tokens: Record<string, string>): string {
	let previous;
	do {
		previous = value;
		value = value.replace(
			/var\((--[\w-]+)(?:,\s*((?:[^()]|\([^()]*\))*))?\)/g,
			(match, name: string, fallback?: string) =>
				tokens[name] ??
				(fallback === undefined ? match : fallback.trim()),
		);
	} while (value !== previous);
	return value;
}

export const colourToken =
	/color-mix\(in srgb, [^()]*(?:\([^()]*\))?[^()]*\)|#[0-9a-f]{3,8}\b|\brgba?\([^()]*\)|\b(?:white|black|transparent)\b/gi;

/** Resolves roles and writes every colour as `rgba()` so equal colours compare equal. */
export function normalise(value: string, tokens: Record<string, string>) {
	return resolve(value, tokens).replace(colourToken, (c) => {
		const [r, g, b, a] = parseColor(c).map((v, i) =>
			i < 3 ? Math.round(v) : +v.toFixed(3),
		);
		return `rgba(${r}, ${g}, ${b}, ${a})`;
	});
}

export function rootTokens(css: string) {
	const root = declarations(css).filter(
		(d) => d.selector === ":root" && d.property.startsWith("--ms3-"),
	);
	return Object.fromEntries(root.map((d) => [d.property, d.value]));
}
