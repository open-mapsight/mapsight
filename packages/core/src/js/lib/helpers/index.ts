export {isDevelopment} from "./isDevelopment";

export const hasGeolocationSupport = (() => {
	// eslint-disable-next-line n/no-unsupported-features/node-builtins
	const nav = typeof navigator === "undefined" ? undefined : navigator;
	if (!nav || !("geolocation" in nav)) {
		return false;
	}

	// Runtimes without a page location (for example React Native with a
	// geolocation implementation) have no secure-context rule to apply.
	if (typeof location === "undefined") {
		return true;
	}

	return (
		location.protocol === "https:" ||
		location.hostname === "localhost" ||
		location.hostname.endsWith(".localhost") ||
		location.hostname === "127.0.0.1"
	);
})();
