import {defineConfig} from "eslint/config";

import baseConfig, {
	testFilesEslintConfig,
} from "../../configs/eslint-config-base.mts";

export default defineConfig([
	baseConfig,
	testFilesEslintConfig,
	{
		// Browser API; eslint-plugin-n treats `localStorage` as a Node experimental builtin.
		files: ["src/js/local-storage.ts"],
		rules: {
			"n/no-unsupported-features/node-builtins": [
				"error",
				{version: ">=24.15.0", ignores: ["localStorage"]},
			],
		},
	},
]);
