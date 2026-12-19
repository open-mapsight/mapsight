import type Control from "ol/control/Control";

import type {MapController} from "@/lib/map/controller";
import {type Description, di, updateProxyObject} from "@/ol-proxy";

import WithMap from "./WithMap";
import proxyPassOpenLayersEventsToMapController from "./proxyPassOpenLayersEventsToMapController";

type ControlDefinition = Description;

export default class WithControls extends WithMap {
	override init() {
		const map = this.getMap();
		if (!map) {
			console.error(
				"Could not initialize WithControls mixin. Map is not defined.",
			);
			return;
		}

		const controls: Record<string, Control> = {};

		this.getAndObserveUncontrolled<
			Record<string, ControlDefinition | undefined> | undefined
		>(
			(state) =>
				state.controls as
					Record<string, ControlDefinition | undefined> | undefined,
			(newDefinitions, oldDefinitions) => {
				const nextDefinitions = newDefinitions ?? {};
				const previousDefinitions = oldDefinitions ?? {};
				const ids = new Set([
					...Object.keys(controls),
					...Object.keys(previousDefinitions),
					...Object.keys(nextDefinitions),
				]);

				for (const id of ids) {
					const newDefinition = nextDefinitions[id];
					const oldDefinition = previousDefinitions[id];
					updateProxyObject({
						di: di,
						oldObject: controls[id],
						oldDefinition,
						newDefinition,
						remover: () => {
							const control = controls[id];
							if (control !== undefined) {
								map.removeControl(control);
							}
							delete controls[id];
						},
						adder: (object) => {
							controls[id] = object;
							map.addControl(object);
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
