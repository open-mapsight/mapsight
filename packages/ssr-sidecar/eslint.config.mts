import {defineConfig} from "eslint/config";

import baseConfig, {
	testFilesEslintConfig,
} from "../../configs/eslint-config-base.mts";

export default defineConfig([
	baseConfig,
	testFilesEslintConfig,
	{
		// src/server.ts is the source of the `bin` entry (dist/server.js)
		files: ["src/server.ts"],
		rules: {"n/hashbang": "off"},
	},
]);
