import fs from "node:fs/promises";
import path from "node:path";

function isCssWhitespace(charCode: number): boolean {
	return (
		charCode === 0x09 ||
		charCode === 0x0a ||
		charCode === 0x0c ||
		charCode === 0x0d ||
		charCode === 0x20
	);
}

function isCssNewline(charCode: number): boolean {
	return charCode === 0x0a || charCode === 0x0c || charCode === 0x0d;
}

function isCssIdentChar(charCode: number): boolean {
	return (
		(charCode >= 0x30 && charCode <= 0x39) || // 0-9
		(charCode >= 0x41 && charCode <= 0x5a) || // A-Z
		(charCode >= 0x61 && charCode <= 0x7a) || // a-z
		charCode === 0x2d || // -
		charCode === 0x5f || // _
		charCode >= 0x80
	);
}

function isHexDigit(charCode: number): boolean {
	return (
		(charCode >= 0x30 && charCode <= 0x39) || // 0-9
		(charCode >= 0x41 && charCode <= 0x46) || // A-F
		(charCode >= 0x61 && charCode <= 0x66) // a-f
	);
}

function consumeCssEscape(
	css: string,
	backslashPos: number,
	allowLineContinuation: boolean,
): {end: number; valid: boolean} {
	const next = backslashPos + 1;

	if (next >= css.length) {
		return {end: css.length, valid: false};
	}

	const nextCode = css.charCodeAt(next);

	if (isCssNewline(nextCode)) {
		if (!allowLineContinuation) {
			return {end: next, valid: false};
		}

		if (nextCode === 0x0d && css.charCodeAt(next + 1) === 0x0a) {
			return {end: next + 2, valid: true};
		}

		return {end: next + 1, valid: true};
	}

	if (isHexDigit(nextCode)) {
		let i = next + 1;
		const maxEnd = Math.min(css.length, next + 6);

		while (i < maxEnd && isHexDigit(css.charCodeAt(i))) {
			i += 1;
		}

		if (i < css.length && isCssWhitespace(css.charCodeAt(i))) {
			if (css.charCodeAt(i) === 0x0d && css.charCodeAt(i + 1) === 0x0a) {
				i += 2;
			} else {
				i += 1;
			}
		}

		return {end: i, valid: true};
	}

	return {end: next + 1, valid: true};
}

function skipWhitespace(css: string, start: number): number {
	let i = start;

	while (i < css.length && isCssWhitespace(css.charCodeAt(i))) {
		i += 1;
	}

	return i;
}

function skipWhitespaceAndComments(css: string, start: number): number {
	let i = start;

	while (i < css.length) {
		if (isCssWhitespace(css.charCodeAt(i))) {
			i += 1;
			continue;
		}

		if (css[i] === "/" && css[i + 1] === "*") {
			const commentEnd = css.indexOf("*/", i + 2);
			i = commentEnd === -1 ? css.length : commentEnd + 2;
			continue;
		}

		break;
	}

	return i;
}

function scanQuotedString(
	css: string,
	quoteStart: number,
): {end: number; closed: boolean} {
	const quote = css[quoteStart];
	let i = quoteStart + 1;

	while (i < css.length) {
		const ch = css[i]!;

		if (ch === "\\") {
			i = consumeCssEscape(css, i, true).end;
			continue;
		}

		if (ch === quote) {
			return {end: i, closed: true};
		}

		if (isCssNewline(css.charCodeAt(i))) {
			return {end: i, closed: false};
		}

		i += 1;
	}

	return {end: css.length, closed: false};
}

function skipBadUrlRemnants(css: string, start: number): number {
	let i = start;

	while (i < css.length) {
		const ch = css[i]!;

		if (ch === "\\") {
			const escaped = consumeCssEscape(css, i, false);
			i = escaped.valid ? escaped.end : i + 1;
			continue;
		}

		if (ch === ")") {
			return i + 1;
		}

		i += 1;
	}

	return css.length;
}

function stripTrailingSlashes(value: string): string {
	let end = value.length;
	while (end > 0 && value.charCodeAt(end - 1) === 0x2f) {
		end -= 1;
	}
	return value.slice(0, end);
}

export function rewriteCssUrlPaths(css: string, assetBasePath: string): string {
	const normalizedBase = stripTrailingSlashes(assetBasePath);

	if (normalizedBase.length === 0) {
		return css;
	}

	const alreadyPrefixed = `${normalizedBase}/img/`;
	let result = "";
	let cursor = 0;
	let i = 0;
	let prevWasIdentEscape = false;

	while (i < css.length) {
		const ch = css[i]!;

		// Skip CSS comments: /* ... */
		if (ch === "/" && css[i + 1] === "*") {
			const commentEnd = css.indexOf("*/", i + 2);
			i = commentEnd === -1 ? css.length : commentEnd + 2;
			prevWasIdentEscape = false;
			continue;
		}

		// Skip CSS escapes outside strings (e.g. `.foo\"bar`, `\\`, `\url(`)
		if (ch === "\\") {
			const escaped = consumeCssEscape(css, i, false);
			i = escaped.valid ? escaped.end : i + 1;
			prevWasIdentEscape = escaped.valid;
			continue;
		}

		// Skip standalone quoted string literals outside url(...)
		if (ch === '"' || ch === "'") {
			const scanned = scanQuotedString(css, i);
			i = scanned.closed ? scanned.end + 1 : scanned.end;
			prevWasIdentEscape = false;
			continue;
		}

		// Match actual CSS url( tokens (case-insensitive, not preceded by ident char or escape)
		if (
			(ch === "u" || ch === "U") &&
			css.slice(i, i + 4).toLowerCase() === "url(" &&
			!prevWasIdentEscape &&
			(i === 0 || !isCssIdentChar(css.charCodeAt(i - 1)))
		) {
			const openParenEnd = i + 4;
			const valueStart = skipWhitespace(css, openParenEnd);

			if (valueStart >= css.length) {
				break;
			}

			const firstChar = css[valueStart]!;

			if (firstChar === '"' || firstChar === "'") {
				const scanned = scanQuotedString(css, valueStart);

				if (scanned.closed) {
					const closePos = skipWhitespaceAndComments(
						css,
						scanned.end + 1,
					);

					if (css[closePos] === ")") {
						const rawUrl = css.slice(valueStart + 1, scanned.end);

						if (
							rawUrl.startsWith("/img/") &&
							!rawUrl.startsWith(alreadyPrefixed)
						) {
							result +=
								css.slice(cursor, valueStart + 1) +
								normalizedBase +
								rawUrl +
								css.slice(scanned.end, closePos + 1);
							cursor = closePos + 1;
						}

						i = closePos + 1;
						prevWasIdentEscape = false;
						continue;
					}

					// Valid quoted string followed by modifiers or malformed trailing tokens:
					// never rewind into the already-closed string literal.
					i = closePos;
					prevWasIdentEscape = false;
					continue;
				}

				// Unclosed quoted string (terminated at newline or EOF): resume from the
				// newline/EOF boundary so subsequent lines still parse normally.
				i = scanned.end;
				prevWasIdentEscape = false;
				continue;
			}

			// Unquoted url(...) token
			let valueEnd = valueStart;
			let invalid = false;

			while (valueEnd < css.length) {
				const urlChar = css[valueEnd]!;

				if (urlChar === "\\") {
					const escaped = consumeCssEscape(css, valueEnd, false);

					if (!escaped.valid) {
						invalid = true;
						break;
					}

					valueEnd = escaped.end;
					continue;
				}

				if (
					urlChar === ")" ||
					isCssWhitespace(css.charCodeAt(valueEnd))
				) {
					break;
				}

				if (urlChar === '"' || urlChar === "'" || urlChar === "(") {
					invalid = true;
					break;
				}

				valueEnd += 1;
			}

			if (!invalid) {
				const closePos = skipWhitespace(css, valueEnd);

				if (css[closePos] === ")") {
					const rawUrl = css.slice(valueStart, valueEnd);

					if (
						rawUrl.startsWith("/img/") &&
						!rawUrl.startsWith(alreadyPrefixed)
					) {
						result +=
							css.slice(cursor, valueStart) +
							normalizedBase +
							rawUrl +
							css.slice(valueEnd, closePos + 1);
						cursor = closePos + 1;
					}

					i = closePos + 1;
					prevWasIdentEscape = false;
					continue;
				}
			}

			i = skipBadUrlRemnants(css, valueEnd);
			prevWasIdentEscape = false;
			continue;
		}

		prevWasIdentEscape = false;
		i += 1;
	}

	return cursor === 0 ? css : result + css.slice(cursor);
}

export async function rewriteAbsoluteAssetPaths(
	targetDir: string,
	assetBasePath: string,
): Promise<void> {
	const entries = await fs.readdir(targetDir, {withFileTypes: true});

	for (const entry of entries) {
		const entryPath = path.join(targetDir, entry.name);

		if (entry.isDirectory()) {
			await rewriteAbsoluteAssetPaths(entryPath, assetBasePath);
			continue;
		}

		if (!entry.name.endsWith(".css")) {
			continue;
		}

		const css = await fs.readFile(entryPath, "utf8");
		const rewritten = rewriteCssUrlPaths(css, assetBasePath);

		if (rewritten !== css) {
			await fs.writeFile(entryPath, rewritten, "utf8");
		}
	}
}
