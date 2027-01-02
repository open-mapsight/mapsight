import {defineConfig} from "vitest/config";

export default defineConfig({
	test: {
		include: ["src/js/**/*.test.ts"],
		environment: "node",
		pool: "vmThreads",
		fsModuleCache: true,
	},
});
