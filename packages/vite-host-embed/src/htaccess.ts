import type {HostEmbedCacheConfig, HostEmbedConfig} from "./types.ts";

function escapeRegExp(value: string): string {
	return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normalizeBasePrefix(base: string): string {
	let end = base.length;
	while (end > 0 && base.charCodeAt(end - 1) === 0x2f) {
		end -= 1;
	}
	return base.slice(0, end);
}

export function buildCacheControlBlock(config: HostEmbedCacheConfig): string {
	const uniqueEntries = [
		...new Set(
			[...Object.keys(config.embedTypeEntries), config.runtimeEntry]
				.map((entry) => entry.trim())
				.filter((entry) => entry.length > 0),
		),
	];
	const escapedEntries = uniqueEntries.map(escapeRegExp);
	const jsFilesMatchBlock =
		escapedEntries.length === 0
			? ""
			: `\n\t<FilesMatch "^${
					escapedEntries.length === 1
						? escapedEntries[0]
						: `(${escapedEntries.join("|")})`
				}\\.js$">\n\t\tHeader set Cache-Control "no-cache"\n\t</FilesMatch>\n`;

	const trimmedStylesheet = config.appStylesheet.trim();
	const cssFilesMatchBlock =
		trimmedStylesheet.length === 0
			? ""
			: `\n\t<FilesMatch "^${escapeRegExp(trimmedStylesheet)}$">\n\t\tHeader set Cache-Control "no-cache"\n\t</FilesMatch>\n`;

	return `# Cache: stable entry wrappers revalidate; hashed modules and CSS are immutable.
<IfModule mod_headers.c>
	<FilesMatch "-[a-zA-Z0-9_-]{8,}\\.(js|css)$">
		Header set Cache-Control "public, max-age=31536000, immutable"
	</FilesMatch>
${jsFilesMatchBlock}${cssFilesMatchBlock}</IfModule>
`;
}

export function buildHtaccess(config: HostEmbedConfig): string {
	const snippetsDir = config.snippetsDir ?? "dist/snippets";
	const assetsBase = normalizeBasePrefix(config.assetsBase);

	return `# Mapsight host embed static assets under ${assetsBase}/.
# Page HTML comes from the host CMS (paste ${snippetsDir}/*.html body into pages or templates).
<IfModule mod_rewrite.c>
	RewriteEngine On
	RewriteBase ${assetsBase}/

	RewriteRule ^assets/ - [L]
	RewriteRule ^img/ - [L]
	RewriteRule ^data/ - [L]
</IfModule>

${buildCacheControlBlock(config)}
`;
}
