import {test as base, expect} from "@playwright/test";

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]"]);

/** True for loopback URLs and for URLs that never touch the network. */
export function isLocalUrl(url: string) {
	if (/^(data|blob|about):/.test(url)) {
		return true;
	}
	try {
		return LOOPBACK_HOSTS.has(new URL(url).hostname);
	} catch {
		return false;
	}
}

export type NetworkGuard = {
	/** Non-loopback requests the page attempted; all of them were aborted. */
	blocked: string[];
};

/**
 * Every test fails if the page attempts a request (HTTP or WebSocket) to
 * anything but the loopback dev server, or reports an uncaught error.
 */
export type PageErrors = {
	errors: string[];
	/** Tolerate errors matching `pattern` (for tests that provoke them). */
	ignore(pattern: RegExp): void;
};

export const test = base.extend<{
	networkGuard: NetworkGuard;
	pageErrors: PageErrors;
}>({
	networkGuard: [
		async ({context}, use) => {
			const guard: NetworkGuard = {blocked: []};
			await context.route("**/*", async (route) => {
				const url = route.request().url();
				if (isLocalUrl(url)) {
					await route.continue();
					return;
				}
				guard.blocked.push(url);
				await route.abort("blockedbyclient");
			});
			await context.routeWebSocket(/.*/, (webSocket) => {
				if (isLocalUrl(webSocket.url())) {
					webSocket.connectToServer();
					return;
				}
				guard.blocked.push(webSocket.url());
				void webSocket.close();
			});
			await use(guard);
			expect(guard.blocked, "external network requests").toEqual([]);
		},
		{auto: true},
	],
	pageErrors: [
		async ({page}, use) => {
			const errors: string[] = [];
			const ignored: RegExp[] = [];
			page.on("pageerror", (error) => errors.push(String(error)));
			page.on("console", (message) => {
				if (message.type() === "error") {
					errors.push(message.text());
				}
			});
			await use({errors, ignore: (pattern) => ignored.push(pattern)});
			const unexpected = errors.filter(
				(error) => !ignored.some((p) => p.test(error)),
			);
			expect(unexpected, "page errors").toEqual([]);
		},
		{auto: true},
	],
});

export {expect};
