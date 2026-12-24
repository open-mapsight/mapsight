import type OlFeature from "ol/Feature";
import {easeOut} from "ol/easing";
import type Layer from "ol/layer/Layer";
import type VectorSource from "ol/source/Vector";

import clusterFeatures from "@mapsight/lib-ol/feature/cluster";
import getExtentForFeatures from "@mapsight/lib-ol/features/getExtentForFeatures";
import type {ExtendedFitOptions} from "@mapsight/lib-ol/map/fitToExtent";
import {DEFAULT_OPTIONS as FIT_DEFAULT_OPTIONS} from "@mapsight/lib-ol/map/fitToFeatures";

import {getOlFeatureId} from "@/lib/helpers/ol";
import type {MapController} from "@/lib/map/controller";

import {getMotionPreference} from "../runWithMotionPreference";
import {getControllerForLayer} from "../tagLayer";
import ClusterExpansion from "./ClusterExpansion";
import type FeatureSelectionStatesManager from "./FeatureSelectionStatesManager";
import type FeatureSourceConnector from "./FeatureSourceConnector";
import createCreateClusterIntoSingleFeature from "./createCreateClusterIntoSingleFeature";
import createCreateClusterIntoSpreadRadiusFeature from "./createCreateClusterIntoSpreadRadiusFeature";
import defaultClusterFeaturePropertiesFunction from "./defaultClusterFeaturePropertiesFunction";

const SPREAD_CLOSE_TO_MINIMUM_THRESHOLD = 1.5;

type GetFeatureInExtentArgs = Parameters<
	InstanceType<typeof VectorSource>["getFeaturesInExtent"]
>;

type GetFeatureInExtent = (...args: GetFeatureInExtentArgs) => OlFeature[];

type ClusterData = {
	features: Array<OlFeature>;
	clusterFeature?: OlFeature;
};

export type ClusterOptions = {
	distance: number;
	spread: boolean;
	spreadDistance: number;
	spreadRadius: number;
	spreadFeaturesIfCloseToMinResolution: boolean;
	/**
	 * When a cluster is selected, replace it with its features at once, so that
	 * the zoom pulls them apart, and show the area they cover until shortly
	 * after the zoom. The area is a feature with the style properties
	 * `clusterExpansionArea` and `clusterExpansionOpacity` (1 to 0). With
	 * `prefers-reduced-motion`, and while the map has visible keyboard focus,
	 * the area stays until the user zooms or selects something else. The zoom
	 * eases out unless `fitInViewOptions` has an `easing`. Default `false`.
	 */
	showExpansion?: boolean;
	fitInViewSelections: string[];
	fitInViewOptions: ExtendedFitOptions;
	properties?: Record<string, unknown>;
};

export type FeatureClusterPropertiesFunction = (
	properties: Record<string, unknown>,
	options: ClusterOptions,
) => Record<string, unknown>;

export type FeatureClusterCache = Map<string, ClusterData>;

export default class FeatureClusterManager {
	readonly expansion = new ClusterExpansion();
	private _featureSourceConnector: FeatureSourceConnector;
	private _featureSelectionStatesManager: FeatureSelectionStatesManager;
	private readonly _options: ClusterOptions;
	private readonly _clusterCache: FeatureClusterCache = new Map();
	private _resolution: number | null = null;
	/**
	 * Resolution the opened cluster is zoomed to, if that zoom is animated and
	 * known in advance.
	 */
	private _expansionResolution: number | null = null;
	private _active = false;
	private _needsRefresh = true;
	/** Whether the last run merged features into the cached clusters. */
	private _isClustered = false;
	private _layer: Layer | null = null;
	private _mapController: MapController | null = null;

	constructor(
		featureSourceConnector: FeatureSourceConnector,
		featureSelectionStatesManager: FeatureSelectionStatesManager,
	) {
		this._featureSourceConnector = featureSourceConnector;
		this._featureSelectionStatesManager = featureSelectionStatesManager;

		this._options = {
			distance: 20, // TODO: Magic number
			spread: false,
			spreadDistance: 10, // TODO: Magic number
			spreadRadius: 25, // TODO: Magic number
			spreadFeaturesIfCloseToMinResolution: true, // TODO: keep default?
			showExpansion: false,
			fitInViewSelections: ["select"], // TODO: keep default?
			fitInViewOptions: {
				...FIT_DEFAULT_OPTIONS,
				maxZoom: 9999,
				nearest: false,
				skipIfInView: false,
			},
		};

		this._featureSelectionStatesManager.addChangeListener(() => {
			this._leaveExpansionOnSelection();
			this._clusterCache.forEach((cluster, clusterId) => {
				this._handleSelectionChangeCluster(clusterId, cluster);
			});
		});
	}

	_handleSelectionChangeCluster(clusterId: string, cluster: ClusterData) {
		const {fitInViewSelections, fitInViewOptions} = this._options;

		let doFitClusterFeaturesInView = false;

		cluster.features.forEach((feature) => {
			const featureId = getOlFeatureId(feature);
			if (!featureId) {
				return;
			}

			const state = this._featureSelectionStatesManager.get(featureId);
			const previousState =
				this._featureSelectionStatesManager.getPrevious(featureId);
			if (
				state &&
				state !== previousState &&
				fitInViewSelections &&
				fitInViewSelections.indexOf(state) > -1
			) {
				this._needsRefresh = true;
				doFitClusterFeaturesInView = true;
			}
		});

		// zoom to features when selecting the cluster (e.g. through a direct click on the feature in the map)
		if (fitInViewSelections) {
			const clusterState =
				this._featureSelectionStatesManager.get(clusterId);
			const previousClusterState =
				this._featureSelectionStatesManager.getPrevious(clusterId);
			if (
				clusterState &&
				clusterState !== previousClusterState &&
				fitInViewSelections.indexOf(clusterState) > -1
			) {
				doFitClusterFeaturesInView = true;
				this._openExpansion(clusterId, cluster);

				// immediately deselect the cluster feature
				this._featureSelectionStatesManager.deselect(
					clusterState,
					clusterId,
				);
			}
		}

		if (doFitClusterFeaturesInView) {
			this._mapController?.fitMapViewToFeatures(
				cluster.features,
				// start fast, so that the opened features soon come apart
				this.expansion.isOpening()
					? {easing: easeOut, ...fitInViewOptions}
					: fitInViewOptions,
			);
		}
	}

	private _openExpansion(clusterId: string, cluster: ClusterData) {
		if (this._options.showExpansion) {
			const target = this._mapController?.getMap()?.getTargetElement();
			this._expansionResolution = this._getFitResolution(
				cluster.features,
			);
			this.expansion.open(
				clusterId,
				cluster.features,
				target?.matches(":focus-visible") ?? false,
			);
			this._needsRefresh = true;
		}
	}

	/** Resolution the view has after an animated fit; null if there is none. */
	private _getFitResolution(features: OlFeature[]) {
		const map = this._mapController?.getMap();
		const size = map?.getSize();
		const {
			duration,
			padding = [0, 0, 0, 0],
			maxZoom,
			keepZoom,
			skipIfInView,
		} = this._options.fitInViewOptions;
		if (
			!map ||
			!size ||
			!duration ||
			keepZoom ||
			skipIfInView !== false ||
			getMotionPreference()?.matches
		) {
			return null;
		}

		const view = map.getView();
		const inset = view.padding ?? [0, 0, 0, 0];
		const space = (length: number, start: 0 | 1, end: 2 | 3) =>
			length -
			padding[start]! -
			padding[end]! -
			inset[start]! -
			inset[end]!;
		return Math.max(
			view.getResolutionForExtent(getExtentForFeatures(features), [
				space(size[0]!, 1, 3),
				space(size[1]!, 0, 2),
			]),
			maxZoom === undefined ? 0 : view.getResolutionForZoom(maxZoom),
			view.getMinResolution(),
		);
	}

	/** Selecting a feature outside the opened cluster ends its expansion. */
	private _leaveExpansionOnSelection() {
		if (
			this.expansion.isOpen() &&
			this._options.fitInViewSelections?.some((selection) =>
				this._featureSelectionStatesManager
					.getAllFeaturesWithState(selection)
					?.some((id) => !this.expansion.hasMember(id)),
			)
		) {
			this.expansion.clear();
			this._needsRefresh = true;
		}
	}

	setOptions(options: Partial<ClusterOptions>) {
		Object.assign(this._options, options);
	}

	setActive(active: boolean) {
		this._active = active;
	}

	setResolution(resolution: number) {
		if (resolution !== this._resolution) {
			this._updateExpansionOnZoom(resolution);
			this._resolution = resolution;
			this._needsRefresh = true;
		}
	}

	/** Zooming in opens the cluster, any later zoom ends its expansion. */
	private _updateExpansionOnZoom(resolution: number) {
		if (!this.expansion.isOpen()) return;

		// Layers with `updateWhileAnimating` get here during the zoom, but not
		// again after its last frame.
		if (
			this._mapController?.getMap()?.getView().getAnimating() &&
			!(resolution < (this._expansionResolution ?? 0) * 1.001)
		) {
			return;
		}
		const zoomsIn =
			this._resolution === null || resolution < this._resolution;
		if (this.expansion.isOpening() && zoomsIn) {
			this.expansion.arrive();
		} else {
			this.expansion.clear();
		}
	}

	setLayer(layer: Layer) {
		this._layer = layer;
		this._mapController = getControllerForLayer(layer) ?? null;
	}

	/**
	 * The current cluster features that contain any of the given features.
	 * `undefined` if the clusters themselves have to be computed again.
	 */
	getClustersAffectedBy(
		featureIds: ReadonlySet<string>,
	): Array<OlFeature> | undefined {
		if (
			this._needsRefresh ||
			!this._isClustered ||
			// the source shows clusters of two resolutions, the cache holds one
			this.expansion.isOpening()
		) {
			return undefined;
		}
		const affectedClusters: Array<OlFeature> = [];
		for (const [clusterId, cluster] of this._clusterCache) {
			if (featureIds.has(clusterId)) {
				// The properties function may depend on the cluster's own state.
				return undefined;
			}
			if (
				cluster.clusterFeature &&
				cluster.features.some((feature) => {
					const id = getOlFeatureId(feature);
					return id !== undefined && featureIds.has(id);
				})
			) {
				affectedClusters.push(cluster.clusterFeature);
			}
		}
		return affectedClusters;
	}

	needsRefresh() {
		return this._active && this._needsRefresh;
	}

	isActive() {
		return this._active;
	}

	/**
	 * Get clustered features from features for the given resolution and layer.
	 *
	 * @param features features
	 * @param getFeaturesInExtent get features in extent
	 * @returns clustered features
	 */
	applyClusteringToFeatures(
		features: Array<OlFeature>,
		getFeaturesInExtent: GetFeatureInExtent,
	): Array<OlFeature> {
		this._needsRefresh = false;
		this._isClustered = false;

		if (!this._active) {
			return features;
		}

		const resolution = this._resolution;
		if (!resolution) {
			return features;
		}

		// The zoom itself pulls the features of an opened cluster apart: show
		// them as they will be after it, and everything else as it is.
		const target = this._expansionResolution;
		if (this.expansion.isOpening() && target && target < resolution) {
			const cluster = (at: number) =>
				this._applyClusteringAtResolution(
					features,
					getFeaturesInExtent,
					at,
				);
			const opened = cluster(target).filter((feature) =>
				this.expansion.includes(feature),
			);
			const others = cluster(resolution).filter(
				(feature) => !this.expansion.includes(feature),
			);
			return this.expansion.cover([...others, ...opened], target);
		}

		return this.expansion.cover(
			this._applyClusteringAtResolution(
				features,
				getFeaturesInExtent,
				resolution,
			),
			resolution,
		);
	}

	private _applyClusteringAtResolution(
		features: Array<OlFeature>,
		getFeaturesInExtent: GetFeatureInExtent,
		resolution: number,
	): Array<OlFeature> {
		// Check if we should spread because the resolution is close to minimum
		let spread = this._options.spread;
		if (!spread && this._options.spreadFeaturesIfCloseToMinResolution) {
			const minResolution = Math.max(
				this._layer?.getMinResolution() || 0,
				this._mapController?.getMinResolution() || 0,
			);
			if (minResolution) {
				spread =
					resolution / minResolution <
					SPREAD_CLOSE_TO_MINIMUM_THRESHOLD;
			}
		}

		return spread
			? this._getFeaturesSpread(features, getFeaturesInExtent, resolution)
			: this._getFeaturesClustered(
					features,
					getFeaturesInExtent,
					resolution,
				);
	}

	_getFeaturesSpread(
		features: Array<OlFeature>,
		getFeaturesInExtent: GetFeatureInExtent,
		resolution: number,
	): Array<OlFeature> {
		const createCluster = createCreateClusterIntoSpreadRadiusFeature(
			resolution,
			this._options.spreadRadius,
		);

		return clusterFeatures(
			features,
			resolution,
			getFeaturesInExtent,
			this._options.spreadDistance || this._options.distance,
			createCluster,
		);
	}

	_getFeaturesClustered(
		unClusteredFeatures: Array<OlFeature>,
		getFeaturesInExtent: GetFeatureInExtent,
		resolution: number,
	) {
		const clusterPropsFn =
			this._mapController?.getClusterFeaturePropertiesFunction() ||
			defaultClusterFeaturePropertiesFunction;

		const propertiesFunction = (
			properties: Record<string, unknown>,
			options: ClusterOptions,
		) => {
			const state =
				typeof properties.id === "string"
					? this._featureSelectionStatesManager.get(properties.id)
					: undefined;
			const previousState =
				typeof properties.id === "string"
					? this._featureSelectionStatesManager.getPrevious(
							properties.id,
						)
					: undefined;

			return clusterPropsFn(
				{
					...properties,
					// Add state properties
					state,
					previousState,
				},
				options,
			);
		};

		const previousCache = new Map(this._clusterCache);
		this._clusterCache.clear();

		this._isClustered = true;

		// actually cluster
		return clusterFeatures(
			unClusteredFeatures,
			resolution,
			getFeaturesInExtent,
			this._options.distance,
			createCreateClusterIntoSingleFeature(
				propertiesFunction,
				this._options,
				this._clusterCache,
				previousCache,
			),
		);
	}
}
