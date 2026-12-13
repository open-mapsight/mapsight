import {defineConfig} from "@playwright/test";

export default defineConfig({
	testDir: "./e2e",
	use: {
		baseURL: "http://localhost:5189",
		launchOptions: {args: ["--enable-unsafe-swiftshader"]},
	},
	webServer: {
		command:
			"node ./node_modules/vite/bin/vite.js --port 5189 --strictPort",
		url: "http://localhost:5189/e2e/",
	},
});
