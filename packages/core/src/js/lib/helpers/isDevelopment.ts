/**
 * True if the app runs with `NODE_ENV=development`.
 *
 * Do not use `import.meta` here. This module is part of React Native apps, and
 * their engine Hermes rejects a bundle that contains it anywhere.
 */
export function isDevelopment(): boolean {
	try {
		// Bundlers such as Vite, webpack and Metro replace this expression.
		return process.env.NODE_ENV === "development";
	} catch {
		// There is no `process` in a browser that loads the module directly.
		return false;
	}
}
