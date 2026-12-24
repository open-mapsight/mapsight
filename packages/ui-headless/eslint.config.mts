import {defineConfig} from "eslint/config";

import baseConfig, {
	testFilesEslintConfig,
} from "../../configs/eslint-config-base-react.mts";

export default defineConfig([
	baseConfig,
	{
		name: "mapsight-ui-headless",
		rules: {
			"n/no-unsupported-features/node-builtins": [
				"error",
				{version: ">=24.0.0", ignores: ["navigator"]},
			],
		},
	},
	testFilesEslintConfig,
]);
