const SAFE_HTTP_PROTOCOLS = new Set(["http:", "https:"]);
const SAFE_OUTBOUND_PROTOCOLS = new Set([
	"http:",
	"https:",
	"geo:",
	"mailto:",
	"tel:",
]);

/**
 * Validate a URL for `http:` / `https:` navigation or fetching (including
 * relative paths). Rejects executable schemes (`javascript:`, `data:`, etc.)
 * and protocol-relative (`//…` / `\\…`) URLs.
 */
export function asSafeHttpHref(value: unknown): string | null {
	if (typeof value !== "string") {
		return null;
	}
	const href = value.trim();
	if (!href || href.startsWith("//") || href.startsWith("\\\\")) {
		return null;
	}
	try {
		const protocol = new URL(href, "http://localhost/").protocol;
		return SAFE_HTTP_PROTOCOLS.has(protocol) ? href : null;
	} catch {
		return null;
	}
}

/**
 * Validate an outbound link `href`, permitting `http:`, `https:`, `geo:`,
 * `mailto:`, `tel:`, and relative paths while rejecting executable schemes.
 */
export function asSafeOutboundHref(value: unknown): string | null {
	if (typeof value !== "string") {
		return null;
	}
	const href = value.trim();
	if (!href || href.startsWith("//") || href.startsWith("\\\\")) {
		return null;
	}
	try {
		const protocol = new URL(href, "http://localhost/").protocol;
		return SAFE_OUTBOUND_PROTOCOLS.has(protocol) ? href : null;
	} catch {
		return null;
	}
}
