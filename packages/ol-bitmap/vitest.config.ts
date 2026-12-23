import {defineConfig} from "vitest/config";

export default defineConfig({
	test: {
		environment: "node",
		include: ["src/**/*.test.ts"],
		// The worker tests start processes and use pool timeouts of up to 10 s.
		testTimeout: 30_000,
		setupFiles: ["src/install-ol-node-env.ts"],
	},
});
