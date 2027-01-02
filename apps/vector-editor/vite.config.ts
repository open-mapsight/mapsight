import {readFileSync} from "node:fs";
import {resolve} from "node:path";

import {defineConfig} from "vite";

// https://vitejs.dev/config/
export default defineConfig({
	plugins: [
		{
			name: "copy-third-party-notices",
			generateBundle() {
				this.emitFile({
					type: "asset",
					fileName: "THIRD_PARTY_NOTICES.md",
					source: readFileSync(
						resolve(__dirname, "THIRD_PARTY_NOTICES.md"),
						"utf8",
					),
				});
			},
		},
	],
	optimizeDeps: {
		//include: ['@mapsight/ol-proxy'],
	},
	build: {
		rollupOptions: {
			input: {
				main: resolve(__dirname, "index.html"),
				nested: resolve(__dirname, "vector-editor.html"),
			},
		},
		commonjsOptions: {
			//include: [/@mapsight\/core/, /@mapsight\/lib-redux/],
		},
	},
});
