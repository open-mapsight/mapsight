import {describe, expect, it} from "vitest";

import {extractStateFromFragment, normalizeRenderResult} from "./v1.ts";

describe("extractStateFromFragment", () => {
	it("reads apostrophes that wrapEmbedFragment encodes as &#39;", () => {
		const state = {app: {title: "O'Reilly place"}};
		const encoded = JSON.stringify(state)
			.replace(/&/g, "&amp;")
			.replace(/'/g, "&#39;")
			.replace(/"/g, "&quot;")
			.replace(/</g, "&lt;");
		const html = `<div id="t" class="mapsight-embed" data-dehydrated-state='${encoded}'></div>`;

		expect(extractStateFromFragment(html)).toEqual(state);
	});

	it("reads single-quoted entity-encoded JSON", () => {
		const attribution =
			'<a href="https://www.openstreetmap.org/copyright" rel="external" target="_blank">OpenStreetMap contributors</a>.';
		const state = {map: {layers: {street: {attribution}}}};
		const encoded = JSON.stringify(state)
			.replace(/&/g, "&amp;")
			.replace(/"/g, "&quot;")
			.replace(/</g, "&lt;");
		const html = `<div id="t" class="mapsight-embed" data-dehydrated-state='${encoded}'><!--$--></div>`;

		expect(extractStateFromFragment(html)).toEqual(state);
	});
});

describe("normalizeRenderResult", () => {
	it("uses fragment state instead of the sidecar stub", () => {
		const state = {map: {show: true}, app: {title: "City map"}};
		const encoded = JSON.stringify(state).replace(/"/g, "&quot;");
		const html = `<div id="t" data-dehydrated-state='${encoded}'></div>`;

		expect(normalizeRenderResult(html, {preset: "simpleMap"})).toEqual({
			html,
			state,
		});
	});

	it("preserves explicit object state over fragment state", () => {
		const html =
			'<div id="t" data-dehydrated-state="{&quot;fromHtml&quot;:true}"></div>';
		const state = {explicit: true, count: 3};

		expect(
			normalizeRenderResult({html, state}, {preset: "simpleMap"}),
		).toEqual({html, state});
		expect(
			normalizeRenderResult({html, state: null}, {preset: "simpleMap"}),
		).toEqual({html, state: null});
	});

	it("falls back to fragment or stub state when object result omits state", () => {
		const fragmentState = {map: {zoom: 12}};
		const encoded = JSON.stringify(fragmentState).replace(/"/g, "&quot;");
		const htmlWithState = `<div id="t" data-dehydrated-state="${encoded}"></div>`;

		expect(
			normalizeRenderResult({html: htmlWithState}, {preset: "simpleMap"}),
		).toEqual({html: htmlWithState, state: fragmentState});
		expect(
			normalizeRenderResult(
				{html: "<div></div>", state: undefined},
				{preset: "simpleMap"},
			),
		).toEqual({
			html: "<div></div>",
			state: {app: {ssr: "fragment", preset: "simpleMap"}},
		});
	});

	it("throws RENDER_FAILED when html is empty", () => {
		expect(() => normalizeRenderResult("", {preset: "simpleMap"})).toThrow(
			expect.objectContaining({
				statusCode: 500,
				ssrCode: "RENDER_FAILED",
			}),
		);
		expect(() =>
			normalizeRenderResult({html: ""}, {preset: "simpleMap"}),
		).toThrow(
			expect.objectContaining({
				statusCode: 500,
				ssrCode: "RENDER_FAILED",
			}),
		);
	});
});
