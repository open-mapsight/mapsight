import {defineConfig} from "vitest/config";

export default defineConfig({
	test: {
		environment: "node",
		isolate: false,
		fsModuleCache: true,
		include: ["tests/**/*.test.ts"],
		// CLI/Python subprocess checks and exhaustive Ajv/Zod matrix tests can
		// approach Vitest's 5s default on slower CI runners.
		testTimeout: 30_000,
	},
});
