import {defineConfig} from "@playwright/test";

/**
 * Offline end-to-end test of the "Explore by direction" demo.
 *
 *   pnpm --filter @mapsight/demos test:e2e:spatial-navigation
 *
 * Starts its own Vite dev server on loopback (never reuses a server on the
 * port). The spec aborts and fails on any request that leaves loopback.
 * `DEMOS_TEST_URL` points it at an already running server instead;
 * `PLAYWRIGHT_CHROMIUM_EXECUTABLE` selects a locally installed Chromium.
 */
const port = Number(process.env.SPATIAL_NAV_TEST_PORT ?? 5199);
const baseURL = process.env.DEMOS_TEST_URL ?? `http://127.0.0.1:${port}`;
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;

export default defineConfig({
	testDir: "./e2e",
	testMatch: "spatial-navigation.spec.ts",
	forbidOnly: Boolean(process.env.CI),
	retries: 0,
	workers: 1,
	reporter: "list",
	outputDir: "test-results/spatial-navigation",
	// Viewport, locale and service worker blocking are pinned in the spec.
	use: {
		baseURL,
		trace: "retain-on-failure",
		...(executablePath ? {launchOptions: {executablePath}} : {}),
	},
	webServer: process.env.DEMOS_TEST_URL
		? undefined
		: {
				command: `pnpm run build:mapsightStyle && pnpm run copy && pnpm exec vite --host 127.0.0.1 --port ${port} --strictPort`,
				url: `${baseURL}/ui/spatial-navigation`,
				timeout: 120_000,
				reuseExistingServer: false,
			},
});
