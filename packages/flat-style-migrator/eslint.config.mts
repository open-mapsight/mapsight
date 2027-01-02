import {defineConfig} from "eslint/config";

import baseConfig, {
	testFilesEslintConfig,
} from "../../configs/eslint-config-base.mts";

export default defineConfig([
	baseConfig,
	testFilesEslintConfig,
	{
		// CLI entrypoints are compiled into dist/cli-*.js bin targets
		files: ["src/cli-migrate.ts", "src/cli-drift.ts"],
		rules: {"n/hashbang": "off"},
	},
]);
