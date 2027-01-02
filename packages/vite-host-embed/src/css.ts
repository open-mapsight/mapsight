import fs from "node:fs/promises";
import path from "node:path";

import {transform} from "lightningcss";

const utf8Decoder = new TextDecoder();

function trimTrailingSlashes(value: string): string {
	let end = value.length;
	while (end > 0 && value.charCodeAt(end - 1) === 0x2f) {
		end -= 1;
	}
	return end === value.length ? value : value.slice(0, end);
}

/**
 * Minifiers put all rules on one line. Vite and source maps add a comment on a
 * line of its own, so a line break alone does not mean the file is readable.
 */
function isMinified(css: string): boolean {
	const ruleLines = css.split("\n").filter((line) => {
		const text = line.trim();
		return text && !(text.startsWith("/*") && text.endsWith("*/"));
	});
	return ruleLines.length <= 1;
}

export function rewriteCssUrlPaths(css: string, assetBasePath: string): string {
	const normalizedBase = trimTrailingSlashes(assetBasePath);
	if (!normalizedBase || !css.includes("/img/")) {
		return css;
	}

	const alreadyPrefixed = `${normalizedBase}/img/`;
	let changed = false;

	const result = transform({
		filename: "embed.css",
		code: Buffer.from(css),
		minify: isMinified(css),
		errorRecovery: true,
		visitor: {
			Url(url) {
				if (
					url.url.startsWith("/img/") &&
					!url.url.startsWith(alreadyPrefixed)
				) {
					changed = true;
					return {
						...url,
						url: `${normalizedBase}${url.url}`,
					};
				}
				return url;
			},
		},
	});

	return changed ? utf8Decoder.decode(result.code) : css;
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
