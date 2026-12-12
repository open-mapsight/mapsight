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
			"react-hooks/refs": "warn",
			"react-hooks/set-state-in-effect": "warn",
			"@typescript-eslint/no-unsafe-argument": "warn",
			"@typescript-eslint/no-unsafe-call": "warn",
			"@typescript-eslint/no-unsafe-member-access": "warn",
			"@typescript-eslint/no-unsafe-assignment": "warn",
			"@typescript-eslint/no-unsafe-return": "warn",
			"@typescript-eslint/prefer-promise-reject-errors": "warn",
			"@typescript-eslint/no-explicit-any": "warn",
		},
	},
	testFilesEslintConfig,
]);
