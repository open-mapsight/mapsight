import type OlFeature from "ol/Feature";
import type FeatureFormat from "ol/format/Feature";
import type GeoJSONFormat from "ol/format/GeoJSON";
import type OlGeometry from "ol/geom/Geometry";
import type {ProjectionLike} from "ol/proj";
import VectorSource from "ol/source/Vector";

import type {Unsubscribe} from "@reduxjs/toolkit";

import {
	DEFAULT_CORE_PROPERTY_KEYS,
	corePropertyKeysEqual,
} from "@mapsight/lib-ol/feature/defaultCorePropertyKeys";
import {getAndObserveState} from "@mapsight/lib-redux/observe-state";

import {featureCollectionFeaturesKey} from "@/lib/feature-sources/features-key";
import {createFilteredFeatureSourceSelector} from "@/lib/feature-sources/selectors";
import type {FeatureSourceState} from "@/lib/feature-sources/types";
import type {EnhancedStore} from "@/types";

import {updateFeaturesInSource} from "./updateFeaturesInSource";

const listenerStoreMaps = new WeakMap<
	EnhancedStore,
	Map<string, SharedReadonlyVectorFeatureSource>
>();

type FeatureSourceListener = () => void;

export type BasicFeatureFormat = FeatureFormat<
	OlFeature<
		OlGeometry,
		{
			[p: string]: unknown;
		}
	>
>;

class SharedReadonlyVectorFeatureSource extends VectorSource {
	private readonly _store: EnhancedStore;

	private readonly _controllerName: string;
	private readonly _id: string;
	private readonly _targetControllerName: string;
	private readonly _internalProjection: ProjectionLike | undefined;
	private readonly _externalProjection: ProjectionLike | undefined;

	private _listeners: Array<FeatureSourceListener>;
	private _unsubscribeFromStore: (() => void) | undefined = undefined;
	private _cacheKey?: string;
	private _format: GeoJSONFormat;
	private _corePropertyKeys: ReadonlySet<string> = DEFAULT_CORE_PROPERTY_KEYS;
	private _lastFeaturesKey: string | undefined;
	private _lastData: FeatureSourceState["data"] | undefined;
	private _lastReport: string | undefined;

	constructor(
		store: EnhancedStore,
		controllerName: string,
		id: string,
		targetControllerName: string,
		format: GeoJSONFormat,
		internalProjection?: ProjectionLike,
		externalProjection?: ProjectionLike,
		corePropertyKeys: ReadonlySet<string> = DEFAULT_CORE_PROPERTY_KEYS,
	) {
		super({format});

		this._listeners = [];
		this._store = store;
		this._controllerName = controllerName;
		this._id = id;
		this._targetControllerName = targetControllerName;
		this._format = format;
		this._internalProjection = internalProjection;
		this._externalProjection = externalProjection;
		this._corePropertyKeys = corePropertyKeys;
	}

	setCorePropertyKeys(corePropertyKeys: ReadonlySet<string>) {
		if (corePropertyKeysEqual(this._corePropertyKeys, corePropertyKeys)) {
			return;
		}
		this._corePropertyKeys = corePropertyKeys;
		if (this._lastData) {
			this._applyFeatureSourceData(this._lastData, {force: true});
		}
	}

	static subscribe(
		store: EnhancedStore,
		controllerName: string,
		id: string,
		targetControllerName: string,
		format: GeoJSONFormat,
		internalProjection: ProjectionLike | undefined,
		externalProjection: ProjectionLike | undefined,
		listener: FeatureSourceListener,
		corePropertyKeys: ReadonlySet<string> = DEFAULT_CORE_PROPERTY_KEYS,
	) {
		let map = listenerStoreMaps.get(store);
		if (!map) {
			map = new Map();
			listenerStoreMaps.set(store, map);
		}

		const hash = JSON.stringify([
			controllerName,
			id,
			targetControllerName,
			externalProjection,
			internalProjection,
			format.constructor.name,
		]);

		let instance = map.get(hash);
		if (!instance) {
			instance = new SharedReadonlyVectorFeatureSource(
				store,
				controllerName,
				id,
				targetControllerName,
				format,
				internalProjection,
				externalProjection,
				corePropertyKeys,
			);
			instance._cacheKey = hash;
			map.set(hash, instance);
		} else {
			instance.setCorePropertyKeys(corePropertyKeys);
		}

		return {instance: instance, unsubscribe: instance.subscribe(listener)};
	}

	isAbandoned() {
		return this._listeners.length < 1;
	}

	subscribe(listener: FeatureSourceListener) {
		const wasAbandoned = this.isAbandoned();
		const featuresBefore = this.getFeatures().length;
		const notify = () => listener();
		this._listeners.push(notify);

		if (wasAbandoned) {
			this._unsubscribeFromStore = this._subscribeToSource();
		}

		// getAndObserveState notifies listeners that are already registered
		// when it first applies store data. That covers first subscribe after
		// SSR hydrate. Late joiners, and re-subscribe after abandon when
		// the source already has features, still need an explicit refresh.
		if (
			this.getFeatures().length > 0 &&
			(!wasAbandoned || featuresBefore > 0)
		) {
			listener();
		}

		return () => {
			this._listeners = this._listeners.filter((f) => f !== notify);
			if (this._unsubscribeFromStore && this.isAbandoned()) {
				this._unsubscribeFromStore();
				this._unsubscribeFromStore = undefined;
				this._evictFromCache();
				this._lastData = undefined;
				this._lastFeaturesKey = undefined;
				this.clear(true);
			}
		};
	}

	private _evictFromCache() {
		const map = listenerStoreMaps.get(this._store);
		if (this._cacheKey !== undefined && map?.get(this._cacheKey) === this) {
			map.delete(this._cacheKey);
		}
	}

	private _applyFeatureSourceData(
		data: NonNullable<FeatureSourceState["data"]>,
		{force = false}: {force?: boolean} = {},
	) {
		if (!force && data === this._lastData) {
			return;
		}
		// Same features array (and crs): only collection metadata changed, e.g.
		// the selector reused the features of a poll whose fingerprint matched.
		// Skip the fingerprint, which serialises every feature.
		if (
			!force &&
			this._lastData != null &&
			data.features === this._lastData.features &&
			data.crs === this._lastData.crs
		) {
			this._lastData = data;
			return;
		}
		const featuresKey = featureCollectionFeaturesKey(data);
		if (
			!force &&
			featuresKey !== undefined &&
			featuresKey === this._lastFeaturesKey
		) {
			this._lastData = data;
			return;
		}

		let newFeatures: Array<OlFeature>;
		try {
			newFeatures = this._readFeatures(data);
		} catch (error) {
			this._report("the map cannot read the GeoJSON", error);
			return;
		}

		try {
			updateFeaturesInSource(this, newFeatures, this._corePropertyKeys);
			this._lastFeaturesKey = featuresKey;
			this._lastData = data;
			this._listeners.forEach((listener) => listener());
		} catch (error) {
			this._report("the map could not be updated", error);
		}
	}

	/** Leaves out features that cannot be read, so that they do not hide the others. */
	private _readFeatures(
		data: NonNullable<FeatureSourceState["data"]>,
	): Array<OlFeature> {
		// A named `crs` wins, then the source's configured projection (the one
		// its writes use), then GeoJSON's EPSG:4326 default. readProjection
		// alone returns that default for every collection without a `crs`.
		const dataProjection =
			(data.crs != null
				? this._format.readProjection(data)
				: undefined) ??
			this._externalProjection ??
			this._format.readProjection(data);
		const allFeatures = data.features ?? [];
		const read = (features: typeof allFeatures) =>
			this._format.readFeatures(
				{type: "FeatureCollection", features},
				{dataProjection, featureProjection: this._internalProjection},
			) as Array<OlFeature>;

		try {
			return read(allFeatures);
		} catch (error) {
			const unreadable: string[] = [];
			const features = allFeatures.flatMap((feature) => {
				try {
					return read([feature]);
				} catch {
					unreadable.push(String(feature?.id));
					return [];
				}
			});
			const shownIds = unreadable.slice(0, 5).join(", ");
			this._report(
				`left out ${unreadable.length} of ${allFeatures.length} features that the map cannot read (${shownIds}${unreadable.length > 5 ? ", …" : ""}). Check their geometry`,
				error,
			);
			return features;
		}
	}

	private _report(problem: string, error: unknown) {
		const message = `[mapsight] ${this._controllerName}.${this._id}: ${problem}.`;
		// The same data can arrive again, for example with every refresh.
		if (message !== this._lastReport) {
			this._lastReport = message;
			console.warn(message, error);
		}
	}

	private _subscribeToSource(): Unsubscribe {
		const handleFeatureSourceStateChange = (
			sourceState: FeatureSourceState | undefined,
			previousSource: FeatureSourceState | null | undefined,
		) => {
			if (!sourceState) {
				// Mounted layers keep their last display. A new layer must
				// subscribe without any features from the deleted source.
				if (previousSource) {
					this._evictFromCache();
				}
				return;
			}

			if (sourceState.error) {
				console.info(
					`SharedReadonlyVectorFeatureSource error [${this._controllerName}, ${this._id}]`,
					sourceState.error,
				);
				return;
			}

			if (sourceState.data) {
				this._applyFeatureSourceData(sourceState.data);
			}
		};
		const selector = createFilteredFeatureSourceSelector(
			this._controllerName,
			this._id,
			this._targetControllerName,
		);

		return getAndObserveState(
			this._store,
			selector,
			handleFeatureSourceStateChange,
		);
	}
}

export default SharedReadonlyVectorFeatureSource;
