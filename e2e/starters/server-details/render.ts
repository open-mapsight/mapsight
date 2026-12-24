import nodeEmbed from "../../../packages/ui/dist/embed/node.js";
import createDefaultServerPlugins from "../../../packages/ui/dist/plugins/server-defaults.js";
import type {CreateOptions} from "../../../packages/ui/dist/types.js";
import {createEmbedOptions} from "./options";

export async function render(
	origin: string,
	requestUrlSearch: string,
	createOptions: CreateOptions,
	awaitTimeoutMs?: number,
) {
	const embed = nodeEmbed(
		createEmbedOptions(origin, {
			baseUrl: origin,
			...createOptions,
			plugins: createDefaultServerPlugins({
				renderAwaitListFeatureSourcesLoaded: {awaitTimeoutMs},
				renderAwaitFeatureDetailsLoaded: {awaitTimeoutMs},
			}),
		}),
	);
	await embed.renderAsync({requestUrlSearch});
	return embed.emitFragment({id: "embed"});
}
