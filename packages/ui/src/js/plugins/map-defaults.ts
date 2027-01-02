import type {PluginDefinition} from "../types";
import createLangPlugin from "./common/lang";
import createOlProxyPlugin from "./common/ol-proxy";
import createRuntimeIconStylePlugin from "./common/runtime-icon-style";

/**
 * Plugins for a map with custom controls. The host retains control of the
 * page title, URL, storage and scroll behavior. Create one set per Instance.
 */
export default function createMapPlugins(
	options: {
		olProxy?: Parameters<typeof createOlProxyPlugin>[0];
		runtimeIconStyle?: Parameters<typeof createRuntimeIconStylePlugin>[0];
	} = {},
): PluginDefinition[] {
	return [
		["lang", createLangPlugin()],
		["olProxy", createOlProxyPlugin(options.olProxy)],
		[
			"runtimeIconStyle",
			createRuntimeIconStylePlugin(options.runtimeIconStyle),
		],
	];
}
