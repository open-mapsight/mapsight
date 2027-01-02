import {defineConfig} from "eslint/config";

import baseConfig from "../../configs/eslint-config-base-react.mts";

export default defineConfig([
	baseConfig,
	{
		settings: {
			react: {
				version: "19",
			},
		},
	},
]);
