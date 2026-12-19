import type Interaction from "ol/interaction/Interaction";

import type {MapController} from "@/lib/map/controller";
import VectorFeatureSource from "@/lib/map/lib/VectorFeatureSource/VectorFeatureSource";
import {type Description, di, updateProxyObject} from "@/ol-proxy";

import WithMap from "./WithMap";
import proxyPassOpenLayersEventsToMapController from "./proxyPassOpenLayersEventsToMapController";

type InteractionDefinition = Description;

function cleanupRemovedInteraction(interaction: Interaction) {
	const source =
		"getSource" in interaction &&
		typeof interaction.getSource === "function"
			? (interaction.getSource as () => unknown)()
			: null;

	if (
		"setSource" in interaction &&
		typeof interaction.setSource === "function"
	) {
		(interaction.setSource as (source: null) => void)(null);
	}

	if (source instanceof VectorFeatureSource) {
		source.dispose();
	}

	interaction.dispose();
}

export default class WithInteractions extends WithMap {
	override init() {
		const map = this.getMap();
		if (!map) {
			console.error(
				"Could not initialize WithInteractions mixin. Map is not defined.",
			);
			return;
		}

		const interactions: Record<string, Interaction> = {};

		this.getAndObserveUncontrolled<
			Record<string, InteractionDefinition | undefined> | undefined
		>(
			(state) =>
				state.interactions as
					| Record<string, InteractionDefinition | undefined>
					| undefined,
			(newDefinitions, oldDefinitions) => {
				const nextDefinitions = newDefinitions ?? {};
				const previousDefinitions = oldDefinitions ?? {};
				const ids = new Set([
					...Object.keys(interactions),
					...Object.keys(previousDefinitions),
					...Object.keys(nextDefinitions),
				]);

				for (const id of ids) {
					const newDefinition = nextDefinitions[id];
					const oldDefinition = previousDefinitions[id];
					updateProxyObject({
						di: di,
						oldObject: interactions[id],
						oldDefinition,
						newDefinition,
						remover: () => {
							const interaction = interactions[id];
							if (interaction !== undefined) {
								map.removeInteraction(interaction);
								cleanupRemovedInteraction(interaction);
							}
							delete interactions[id];
						},
						adder: (object) => {
							interactions[id] = object;
							map.addInteraction(object);
							const type =
								newDefinition?.type ?? oldDefinition?.type;
							if (type) {
								proxyPassOpenLayersEventsToMapController(
									this as unknown as MapController,
									object,
									type,
									id,
								);
							}
						},
						parentObject: this,
					});
				}
			},
		);
	}
}
