import {useLayoutEffect} from "react";

// The examples run on static hosts. Only answer the exact fixture URLs while
// their demo is mounted, leaving tiles and other requests with the host.
type Respond = () => Promise<Response>;
const routes = new Map<string, Respond>();

let originalFetch: typeof fetch;
function fixtureFetch(input: RequestInfo | URL, init?: RequestInit) {
	const url =
		input instanceof Request
			? input.url
			: new URL(input, location.href).href;
	return routes.get(url)?.() ?? originalFetch.call(window, input, init);
}

export function useMockFeeds(feeds: Record<string, Respond>) {
	useLayoutEffect(() => {
		if (!routes.size) {
			originalFetch = fetch;
			window.fetch = fixtureFetch;
		}
		for (const [url, respond] of Object.entries(feeds))
			routes.set(url, respond);
		return () => {
			for (const url of Object.keys(feeds)) routes.delete(url);
			if (!routes.size && window.fetch === fixtureFetch)
				window.fetch = originalFetch;
		};
	}, [feeds]);
}

export function fixtureUrl(name: string) {
	return new URL(`/__demo/t05/${name}.json`, location.origin).href;
}

export function delay(ms: number) {
	return new Promise<void>((resolve) => window.setTimeout(resolve, ms));
}
