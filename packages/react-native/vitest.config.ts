import {defineConfig} from "vitest/config";

export default defineConfig({
	test: {
		include: ["src/js/**/*.test.ts", "src/js/**/*.test.tsx"],
		environment: "node",
		pool: "vmThreads",
		fsModuleCache: true,
	},
});
