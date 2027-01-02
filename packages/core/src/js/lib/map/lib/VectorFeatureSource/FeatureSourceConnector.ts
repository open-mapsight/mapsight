import type GeoJSONFormat from "ol/format/GeoJSON";
import type {ProjectionLike} from "ol/proj";
import type VectorSource from "ol/source/Vector";

import {DEFAULT_CORE_PROPERTY_KEYS} from "@mapsight/lib-ol/feature/defaultCorePropertyKeys";

import {async, quiet as quietAction} from "@/lib/base/actions";
import {
	addFeature,
	addFeatures,
	load,
	removeAllFeatures,
	removeFeature,
	updateFeature,
	updateFeatureGeometry,
	updateFeatures,
} from "@/lib/feature-sources/actions";
import {FeatureSourcesController} from "@/lib/feature-sources/controller";
import type {Action, EnhancedStore, Feature, Geometry} from "@/types";

import SharedReadonlyVectorFeatureSource from "./SharedReadonlyVectorFeatureSource";

export default class FeatureSourceConnector {
	private _id: string | null = null;
	private _targetControllerName: string | undefined = undefined;
	private _unsubscribeFeatureSource: (() => void) | null = null;
	private _store: EnhancedStore | null = null;
	private _internalProjection: ProjectionLike;
	private _externalProjection: ProjectionLike | undefined;
	private readonly _onUpdate: () => void;
	private _controllerName: string | undefined = undefined;
	private readonly _format: GeoJSONFormat;
	private _source: SharedReadonlyVectorFeatureSource | null = null;
	private _corePropertyKeys: ReadonlySet<string> = DEFAULT_CORE_PROPERTY_KEYS;
	private _disposed = false;

	constructor({
		onUpdate,
		format,
		internalProjection,
		externalProjection,
	}: {
		onUpdate: () => void;
		format: GeoJSONFormat;
		internalProjection: ProjectionLike;
		externalProjection?: ProjectionLike;
	}) {
		this._internalProjection = internalProjection;
		this._externalProjection = externalProjection;
		this._format = format;
		this._onUpdate = onUpdate;
	}

	private _queueEdit(action: Action) {
		if (!this._controllerName || !this._id || !this._store) {
			return;
		}
		const controller = this._store.getController(this._controllerName);
		if (controller instanceof FeatureSourcesController) {
			controller.queueSourceEdit(this._id, action);
		} else {
			this._store.dispatch(async(action));
		}
	}

	load() {
		if (this._controllerName && this._id)
			this._store?.dispatch(load(this._controllerName, this._id));
	}

	getFeatures() {
		return this._source ? this._source.getFeatures() : [];
	}

	getFeatureById(id: string) {
		return this._source ? this._source.getFeatureById(id) : null;
	}

	getFeaturesInExtent(
		...args: Parameters<
			InstanceType<typeof VectorSource>["getFeaturesInExtent"]
		>
	) {
		return this._source ? this._source.getFeaturesInExtent(...args) : [];
	}

	addFeature(feature: Feature) {
		if (this._controllerName && this._id)
			this._queueEdit(
				addFeature(this._controllerName, this._id, feature),
			);
	}

	addFeatures(features: Feature[]) {
		if (this._controllerName && this._id)
			this._queueEdit(
				addFeatures(this._controllerName, this._id, features),
			);
	}

	updateFeature(featureId: string, feature: Feature, {quiet = false} = {}) {
		if (!this._controllerName || !this._id) return;

		const action = updateFeature(
			this._controllerName,
			this._id,
			featureId,
			feature,
		);
		this._queueEdit(quiet ? quietAction(action) : action);
	}

	updateFeatures(features: Feature[], {quiet = false} = {}) {
		if (!this._controllerName || !this._id) return;

		const action = updateFeatures(this._controllerName, this._id, features);
		this._queueEdit(quiet ? quietAction(action) : action);
	}

	updateFeatureGeometry(
		featureId: string,
		geometry: Geometry,
		{quiet = false} = {},
	) {
		if (!this._controllerName || !this._id) return;

		const action = updateFeatureGeometry(
			this._controllerName,
			this._id,
			featureId,
			geometry,
		);
		this._queueEdit(quiet ? quietAction(action) : action);
	}

	removeFeature(featureId: string) {
		if (!this._controllerName || !this._id) return;

		this._queueEdit(
			removeFeature(this._controllerName, this._id, featureId),
		);
	}

	clear() {
		if (!this._controllerName || !this._id) return;

		this._queueEdit(removeAllFeatures(this._controllerName, this._id));
	}

	setCorePropertyKeys(corePropertyKeys: ReadonlySet<string>) {
		this._corePropertyKeys = corePropertyKeys;
		this._source?.setCorePropertyKeys(corePropertyKeys);
	}

	setId(id: string) {
		this._id = id;
		this._subscribeFeatureSource();
	}

	setStore(store: EnhancedStore) {
		this._store = store;
		this._subscribeFeatureSource();
	}

	setControllerName(featureSourcesControllerName: string) {
		this._controllerName = featureSourcesControllerName;
		this._subscribeFeatureSource();
	}

	setTargetControllerName(ctrName: string) {
		this._targetControllerName = ctrName;
		this._subscribeFeatureSource();
	}

	setInternalProjection(projection: ProjectionLike) {
		if (projection === this._internalProjection) {
			return;
		}
		this._internalProjection = projection;
		this._subscribeFeatureSource();
	}

	setProjection(projection: ProjectionLike) {
		this._externalProjection = projection;
		this._subscribeFeatureSource();
	}

	/**
	 * Release the subscription to the shared feature source and drop the store,
	 * so that nothing is observed or dispatched any more. Setters called
	 * afterwards do not subscribe again.
	 */
	dispose() {
		this._disposed = true;
		this._unsubscribeFeatureSource?.();
		this._unsubscribeFeatureSource = null;
		this._source = null;
		this._store = null;
	}

	_subscribeFeatureSource() {
		if (this._unsubscribeFeatureSource) {
			this._unsubscribeFeatureSource();
			this._source = null;
			this._unsubscribeFeatureSource = null;
		}

		if (
			!this._disposed &&
			this._id &&
			this._store &&
			this._controllerName &&
			this._targetControllerName
		) {
			let sourceWired = false;
			const {instance, unsubscribe} =
				SharedReadonlyVectorFeatureSource.subscribe(
					this._store,
					this._controllerName,
					this._id,
					this._targetControllerName,
					this._format,
					this._internalProjection,
					this._externalProjection,
					() => {
						if (sourceWired) {
							this._onUpdate();
						}
					},
					this._corePropertyKeys,
				);
			this._source = instance;
			this._unsubscribeFeatureSource = unsubscribe;
			sourceWired = true;
			this._onUpdate();
		}
	}
}
