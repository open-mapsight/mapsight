import OlFeature from "ol/Feature";

import {getOlFeatureId} from "@/lib/helpers/ol";

import {getMotionPreference} from "../runWithMotionPreference";
import createHullAroundFeatures from "./createHullAroundFeatures";

/** How long the area stays after the zoom and then fades, in milliseconds. */
const HOLD_DURATION = 500;
const FADE_DURATION = 500;

/** Every opacity is a style of its own, so fade in a few steps. */
const FADE_STEPS = 10;

/** Distance of the area to the features in pixels, enough for their icons. */
const AREA_PADDING = 28;

/**
 * An opened cluster: knows which features belong to it and covers them with an
 * area that fades once the view has arrived. With reduced motion the area stays
 * until `clear()`.
 */
export default class ClusterExpansion {
	private _clusterId: string | null = null;
	private readonly _memberIds = new Set<string>();
	private _area: OlFeature | null = null;
	private _keepArea = false;
	private _hasArrived = false;
	private _frame: number | null = null;

	/** `keepArea`: do not fade the area, show it until `clear()`. */
	open(clusterId: string, members: OlFeature[], keepArea: boolean) {
		this.clear();
		this._clusterId = clusterId;
		this._keepArea = keepArea || !!getMotionPreference()?.matches;
		for (const member of members) {
			const id = getOlFeatureId(member);
			if (id !== undefined) this._memberIds.add(id);
		}
		this._area = new OlFeature({
			clusterExpansionArea: true,
			clusterExpansionOpacity: 1,
			selectable: false,
		});
	}

	clear() {
		if (this._frame !== null) cancelAnimationFrame(this._frame);
		this._frame = null;
		// hides it at once, the next refresh of the source removes it
		this._area?.setGeometry(undefined);
		this._area = null;
		this._clusterId = null;
		this._memberIds.clear();
		this._hasArrived = false;
	}

	isOpen() {
		return this._clusterId !== null;
	}

	/** The view is still on its way to the opened features. */
	isOpening() {
		return this.isOpen() && !this._hasArrived;
	}

	hasMember(featureId: string) {
		return featureId === this._clusterId || this._memberIds.has(featureId);
	}

	/** Also true for smaller clusters and spread lines of its features. */
	includes(feature: OlFeature): boolean {
		const id = feature.get("spreadFeatureId") ?? feature.getId();
		if (id !== undefined && this.hasMember(String(id))) {
			return true;
		}
		const nested = feature.get("clusterFeatures") as
			OlFeature[] | undefined;
		return !!nested?.some((member) => this.includes(member));
	}

	/** Add the area to the features, unless the cluster did not fall apart. */
	cover(features: OlFeature[], resolution: number): OlFeature[] {
		if (
			!this._area ||
			features.some((feature) => feature.getId() === this._clusterId)
		) {
			return features;
		}
		this._area.setGeometry(
			createHullAroundFeatures(
				features.filter((feature) => this.includes(feature)),
				AREA_PADDING * resolution,
			) ?? undefined,
		);
		return [...features, this._area];
	}

	/** Call when the view shows the opened features. */
	arrive() {
		this._hasArrived = true;
		if (this._keepArea) return;

		const startedAt = performance.now() + HOLD_DURATION;
		const fade = () => {
			const faded =
				Math.max(0, performance.now() - startedAt) / FADE_DURATION;
			if (faded >= 1) {
				this.clear();
				return;
			}
			this._area?.set(
				"clusterExpansionOpacity",
				1 - Math.floor(faded * FADE_STEPS) / FADE_STEPS,
			);
			this._frame = requestAnimationFrame(fade);
		};
		fade();
	}
}
