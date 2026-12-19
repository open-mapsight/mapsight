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
		minify: !css.includes("\n"),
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
