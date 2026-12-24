import {JSDOM} from "jsdom";

// browser simulation
export const navigator = {userAgent: "blubb"};
export const requestAnimationFrame = setImmediate;
export const cancelAnimationFrame = clearImmediate;

// shim browser environment for openlayers
const dom = new JSDOM("", {
	pretendToBeVisual: true,
	url: "https://[::1]/",
	contentType: "text/html",
});

// Typed as the browser's own, so that users need no jsdom types.
export const window = dom.window as unknown as Window & typeof globalThis;
export const document: Document = dom.window.document;
