import assert from "node:assert/strict";
import {after, before, describe, it} from "node:test";

import React from "react";
import {renderToStaticMarkup} from "react-dom/server";

import {type ViteDevServer, createServer} from "vite";

import type {ButtonProps} from "./Button.tsx";

describe("Button", () => {
	let server: ViteDevServer;
	let Button: React.ComponentType<ButtonProps>;

	before(async () => {
		server = await createServer({
			configFile: false,
			optimizeDeps: {noDiscovery: true},
			server: {middlewareMode: true, ws: false},
			appType: "custom",
			logLevel: "error",
		});
		const mod = (await server.ssrLoadModule(
			"/src/js/components/vector-editor/Button.tsx",
		)) as {default: React.ComponentType<ButtonProps>};
		Button = mod.default;
	});

	after(async () => {
		await server?.close();
	});

	it("renders react-tooltip v6 data-tooltip-id and data-tooltip-content when label is hidden", () => {
		const html = renderToStaticMarkup(
			React.createElement(Button, {
				icon: "icon-line",
				label: "Linie zeichnen",
			}),
		);

		assert.match(html, /data-tooltip-id="ms3-vector-editor-tooltip"/);
		assert.match(html, /data-tooltip-content="Linie zeichnen"/);
		assert.doesNotMatch(html, /\bdata-tip=/);
		assert.doesNotMatch(html, /\bdata-for=/);
		assert.match(
			html,
			/class="visuallyhidden "[^>]*>Linie zeichnen<\/span>/,
		);
	});

	it("omits tooltip attributes and renders visible label when showLabel is true", () => {
		const html = renderToStaticMarkup(
			React.createElement(Button, {
				icon: "icon-frame-features",
				label: "Alle zentrieren",
				showLabel: true,
			}),
		);

		assert.doesNotMatch(html, /data-tooltip-id=/);
		assert.doesNotMatch(html, /data-tooltip-content=/);
		assert.match(
			html,
			/class="ms3-vector-editor-button__label">Alle zentrieren<\/span>/,
		);
	});

	it("omits tooltip attributes when label is absent and reflects disabled state", () => {
		const html = renderToStaticMarkup(
			React.createElement(Button, {disabled: true}),
		);

		assert.doesNotMatch(html, /data-tooltip-id=/);
		assert.doesNotMatch(html, /data-tooltip-content=/);
		assert.match(html, /disabled=""/);
		assert.match(html, /ms3-vector-editor-button--disabled/);
	});
});
