/**
 * Images from `data:` URLs pass the usual strict Content Security Policy
 * (`img-src 'self' data:`), images from `blob:` URLs do not.
 */
export function svgToDataUrl(svg: string): string {
	// encodeURIComponent() throws on half a surrogate pair, which remains when
	// a label is cut in the middle of an emoji.
	const wellFormed = svg.replace(/\p{Surrogate}/gu, "\uFFFD");
	return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(wellFormed)}`;
}
