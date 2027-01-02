import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {chromium, defineConfig, devices} from "@playwright/test";

const port = 5179;
const baseURL = `http://127.0.0.1:${port}`;

/**
 * Chromium to run. Defaults to the build pinned by @playwright/test; when that
 * is not installed (e.g. on an offline machine with an older Playwright
 * browser cache) the newest cached Linux Chromium is used instead.
 * `PLAYWRIGHT_CHROMIUM_EXECUTABLE` overrides both.
 */
function chromiumExecutable() {
	if (process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE) {
		return process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;
	}
	if (
		fs.existsSync(chromium.executablePath()) ||
		process.platform !== "linux"
	) {
		return undefined;
	}
	const browsers =
		process.env.PLAYWRIGHT_BROWSERS_PATH ??
		path.join(os.homedir(), ".cache", "ms-playwright");
	const candidates = fs.existsSync(browsers)
		? fs
				.readdirSync(browsers)
				.filter((name) => /^chromium-\d+$/.test(name))
				.sort(
					(a, b) => Number(b.split("-")[1]) - Number(a.split("-")[1]),
				)
				.map((name) =>
					path.join(browsers, name, "chrome-linux64", "chrome"),
				)
				.filter((file) => fs.existsSync(file))
		: [];
	if (candidates[0]) {
		console.warn(`Pinned Chromium not installed, using ${candidates[0]}`);
	}
	return candidates[0];
}

export default defineConfig({
	testDir: "./e2e",
	fullyParallel: false,
	forbidOnly: Boolean(process.env.CI),
	retries: process.env.CI ? 1 : 0,
	workers: 1,
	reporter: "list",
	timeout: 60_000,
	expect: {timeout: 10_000},
	use: {
		...devices["Desktop Chrome"],
		baseURL,
		viewport: {width: 1440, height: 960},
		trace: "retain-on-failure",
		serviceWorkers: "block",
		launchOptions: {
			executablePath: chromiumExecutable(),
			args: [
				// Defense in depth next to the request guard in e2e/fixtures.ts:
				// no host other than loopback resolves.
				"--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost",
				"--disable-background-networking",
				"--disable-component-update",
				"--disable-domain-reliability",
				"--disable-sync",
				"--no-first-run",
			],
		},
	},
	webServer: {
		command: `vite --host 127.0.0.1 --port ${port} --strictPort`,
		url: baseURL,
		reuseExistingServer: !process.env.CI,
		timeout: 120_000,
	},
});
