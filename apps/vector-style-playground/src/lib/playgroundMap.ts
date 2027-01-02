import Feature from "ol/Feature";
import OlMap from "ol/Map";
import View from "ol/View";
import {defaults as defaultControls} from "ol/control/defaults";
import type {Coordinate} from "ol/coordinate";
import type Geometry from "ol/geom/Geometry";
import LineString from "ol/geom/LineString";
import Point from "ol/geom/Point";
import Polygon from "ol/geom/Polygon";
import {defaults as defaultInteractions} from "ol/interaction/defaults";
import VectorLayer from "ol/layer/Vector";
import Projection from "ol/proj/Projection";
import VectorSource from "ol/source/Vector";

import {
	addRuntimeIconMapRenderCallback,
	bindRuntimeIconStyleFeatureScope,
} from "@mapsight/traffic-style/runtime";

import {addStyleFeatureScopeHooks} from "@mapsight/lib-ol/style/styleFeatureScope";
import type {MapsightStyleFunction} from "@mapsight/lib-ol/style/styleFunction";

// Icons of `mapsightRuntimeIcon()` are ready later. Then only their features
// get a new style.
bindRuntimeIconStyleFeatureScope(addStyleFeatureScopeHooks);

/** Style function environment of the playground layer. */
export const STYLE_ENV = {style: "features"} as const;

/** Synthetic, non-geographic map units (no base map, no reprojection). */
const PLAYGROUND_PROJECTION = new Projection({
	code: "vector-style-playground",
	units: "pixels",
	extent: [-1000, -1000, 1000, 1000],
});

export type FeatureState = "normal" | "highlight" | "select";

/** Mapsight selection state written to the feature property `state`. */
export const STATE_VALUES: Record<FeatureState, string | undefined> = {
	normal: undefined,
	highlight: "highlight",
	select: "select",
};

export type PlaygroundFeature = {
	id: string;
	label: string;
	feature: Feature<Geometry>;
};

function makeFeature(
	id: string,
	label: string,
	geometry: Geometry,
	properties: Record<string, unknown>,
): PlaygroundFeature {
	const feature = new Feature({geometry, ...properties});
	feature.setId(id);
	return {id, label, feature};
}

/** Synthetic features in pixel-like map units around the origin. */
export function createPlaygroundFeatures(): PlaygroundFeature[] {
	return [
		makeFeature("point", "Ordinary point", new Point([-170, 70]), {
			name: "Ordinary point",
			kind: "stop",
		}),
		makeFeature("cluster", "Cluster (12)", new Point([150, 110]), {
			name: "Cluster of 12 stops",
			cluster: true,
			clusterSize: 12,
		}),
		makeFeature(
			"line",
			"Line",
			new LineString([
				[-330, -150],
				[-210, -40],
				[-90, -130],
				[10, -30],
			]),
			{name: "Route", kind: "route"},
		),
		makeFeature(
			"polygon",
			"Polygon",
			new Polygon([
				[
					[70, -40],
					[310, -40],
					[290, -200],
					[90, -190],
					[70, -40],
				],
			]),
			{name: "Area", kind: "zone"},
		),
	];
}

/** A coordinate inside the drawn part of the feature, used for hit tests and pixel checks. */
export function representativeCoordinate(
	feature: Feature<Geometry>,
): Coordinate {
	const geometry = feature.getGeometry();
	if (geometry instanceof Point) {
		return geometry.getCoordinates();
	}
	if (geometry instanceof LineString) {
		return geometry.getCoordinateAt(0.5);
	}
	if (geometry instanceof Polygon) {
		return geometry.getInteriorPoint().getCoordinates().slice(0, 2);
	}
	return [0, 0];
}

export type StyleRunner = {
	style: MapsightStyleFunction | null;
	onError: (feature: Feature<Geometry>, error: unknown) => void;
};

export function createPlaygroundMap(
	target: HTMLElement,
	features: PlaygroundFeature[],
	runner: StyleRunner,
) {
	const source = new VectorSource({features: features.map((f) => f.feature)});
	const layer = new VectorLayer({
		source,
		updateWhileInteracting: true,
		style: (feature) => {
			if (!runner.style) {
				return [];
			}
			try {
				return runner.style(STYLE_ENV, feature);
			} catch (error) {
				runner.onError(feature as Feature<Geometry>, error);
				return [];
			}
		},
	});
	const map = new OlMap({
		target,
		layers: [layer],
		controls: defaultControls({attribution: false, rotate: false}),
		interactions: defaultInteractions({mouseWheelZoom: false}),
		view: new View({
			projection: PLAYGROUND_PROJECTION,
			center: [0, 0],
			resolution: 1,
		}),
	});
	const fit = () => {
		map.updateSize();
		const extent = source.getExtent();
		if (extent) {
			map.getView().fit(extent, {padding: [50, 50, 50, 50], maxZoom: 28});
		}
	};
	fit();

	const removeIconCallback = addRuntimeIconMapRenderCallback(() =>
		map.render(),
	);
	const dispose = () => {
		removeIconCallback();
		map.setTarget(undefined);
	};

	return {map, layer, source, fit, dispose};
}
