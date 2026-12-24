import browserEmbed from "../../../packages/ui/dist/embed/browser.js";
import createDefaultPlugins from "../../../packages/ui/dist/plugins/browser-defaults.js";
import {createEmbedOptions} from "./options";

browserEmbed(
	document.getElementById("embed")!,
	createEmbedOptions(location.origin, {plugins: createDefaultPlugins()}),
);
