import {register} from "ol/proj/proj4";

import proj4 from "proj4";

import {BaseController} from "../base/controller";
import type {ProjectionsConfig} from "./schema";

export class ProjectionsController extends BaseController {
	override init() {
		this.getAndSubscribeUncontrolled((value) => {
			if (!Array.isArray(value) || value.length === 0) {
				return;
			}
			for (const entry of value as ProjectionsConfig) {
				if (typeof entry !== "string") {
					proj4.defs(...entry);
				} else if (!proj4.defs(entry)) {
					console.warn(
						`mapsight: no definition for the projection "${entry}". Use ["${entry}", "+proj=…"] in \`projections\`.`,
					);
				}
			}
			register(proj4);
		});
	}

	static getProj4() {
		return proj4;
	}
}
