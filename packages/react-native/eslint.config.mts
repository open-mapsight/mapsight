import {defineConfig} from "eslint/config";

import baseConfig, {
	testFilesEslintConfig,
} from "../../configs/eslint-config-base-react.mts";

export default defineConfig([baseConfig, testFilesEslintConfig]);
