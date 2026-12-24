/** Like `isDevelopment` in `@mapsight/core`, without `import.meta` for Hermes. */
export function isDevelopment(): boolean {
	try {
		return process.env.NODE_ENV === "development";
	} catch {
		return false;
	}
}
