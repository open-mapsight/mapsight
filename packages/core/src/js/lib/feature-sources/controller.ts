import isEqual from "lodash/isEqual";

import {
	getAndObserveState,
	observeState,
} from "@mapsight/lib-redux/observe-state";

import {async} from "@/lib/base/actions";
import {BaseController} from "@/lib/base/controller";
import {baseReducer} from "@/lib/base/reducer";
import {
	EVICT_FEATURE_SOURCE_DATA,
	FEATURE_SOURCE_DATA,
	FEATURE_SOURCE_DATA_ADD_FEATURE,
	FEATURE_SOURCE_DATA_ADD_FEATURES,
	FEATURE_SOURCE_DATA_REDO,
	FEATURE_SOURCE_DATA_REMOVE_ALL_FEATURES,
	FEATURE_SOURCE_DATA_REMOVE_FEATURE,
	FEATURE_SOURCE_DATA_REMOVE_FEATURES,
	FEATURE_SOURCE_DATA_UNDO,
	FEATURE_SOURCE_DATA_UPDATE_FEATURE,
	FEATURE_SOURCE_DATA_UPDATE_FEATURES,
	FEATURE_SOURCE_DATA_UPDATE_FEATURE_GEOMETRY,
	FEATURE_SOURCE_DATA_UPDATE_FEATURE_PROPERTY,
	FEATURE_SOURCE_ERROR,
	LOAD_FEATURE_SOURCE,
	LOAD_FEATURE_SOURCE_CANCELLED,
	LOAD_FEATURE_SOURCE_ERROR,
	LOAD_FEATURE_SOURCE_SUCCESS,
	PAUSE_FEATURE_SOURCE_REFRESH_UNTIL_NEXT_LOAD,
	setDataOrError,
} from "@/lib/feature-sources/actions";
import {nextFeatureCollectionFeaturesKey} from "@/lib/feature-sources/features-key";
import {
	createCombinedFeatureSourceSelector,
	getCombinedFeatureSourceBindings,
} from "@/lib/feature-sources/lib/combined";
import {
	nextDataHistory,
	redoChange,
	undoChange,
} from "@/lib/feature-sources/lib/history";
import {
	getSourceData,
	hasFeatureSourceLocalEdits,
} from "@/lib/feature-sources/selectors";
import type {
	FeatureSourceData,
	FeatureSourceState,
	FeatureSourcesState,
} from "@/lib/feature-sources/types";
import type {
	Action,
	Feature,
	FeatureId,
	Geometry,
	State,
	ThunkAction,
} from "@/types";

import {ensureNonNullable} from "../../internal/nonNullable";

type FeatureSourceActionWithId<TType extends string> = Action & {
	type: TType;
	id: string;
};

type FeatureSourcesControllerAction =
	| (FeatureSourceActionWithId<typeof LOAD_FEATURE_SOURCE> & {
			requestId: number;
	  })
	| (FeatureSourceActionWithId<typeof LOAD_FEATURE_SOURCE_CANCELLED> & {
			requestId?: number;
	  })
	| (FeatureSourceActionWithId<typeof EVICT_FEATURE_SOURCE_DATA> & {
			force?: boolean;
	  })
	| (FeatureSourceActionWithId<
			typeof FEATURE_SOURCE_ERROR | typeof LOAD_FEATURE_SOURCE_ERROR
	  > & {
			error: FeatureSourceState["error"];
			requestId?: number;
	  })
	| (FeatureSourceActionWithId<
			typeof FEATURE_SOURCE_DATA | typeof LOAD_FEATURE_SOURCE_SUCCESS
	  > & {
			data: FeatureSourceData;
			requestId?: number;
			loadedAt?: number | null;
	  })
	| FeatureSourceActionWithId<
			| typeof PAUSE_FEATURE_SOURCE_REFRESH_UNTIL_NEXT_LOAD
			| typeof FEATURE_SOURCE_DATA_UNDO
			| typeof FEATURE_SOURCE_DATA_REDO
			| typeof FEATURE_SOURCE_DATA_REMOVE_ALL_FEATURES
	  >
	| (FeatureSourceActionWithId<typeof FEATURE_SOURCE_DATA_ADD_FEATURE> & {
			feature: Feature;
			options?: {replacePrevious?: boolean};
	  })
	| (FeatureSourceActionWithId<typeof FEATURE_SOURCE_DATA_ADD_FEATURES> & {
			features: Feature[];
	  })
	| (FeatureSourceActionWithId<typeof FEATURE_SOURCE_DATA_UPDATE_FEATURE> & {
			featureId: FeatureId;
			feature: Feature;
	  })
	| (FeatureSourceActionWithId<
			typeof FEATURE_SOURCE_DATA_UPDATE_FEATURE_PROPERTY
	  > & {
			featureId: FeatureId;
			propertyId: string;
			value: unknown;
	  })
	| (FeatureSourceActionWithId<typeof FEATURE_SOURCE_DATA_UPDATE_FEATURES> & {
			features: Feature[];
	  })
	| (FeatureSourceActionWithId<
			typeof FEATURE_SOURCE_DATA_UPDATE_FEATURE_GEOMETRY
	  > & {
			featureId: FeatureId;
			geometry: Geometry;
	  })
	| (FeatureSourceActionWithId<typeof FEATURE_SOURCE_DATA_REMOVE_FEATURE> & {
			featureId: FeatureId;
	  })
	| (FeatureSourceActionWithId<typeof FEATURE_SOURCE_DATA_REMOVE_FEATURES> & {
			featureIds: FeatureId[];
	  });

function isFeatureEntry(feature: unknown): feature is Feature {
	return typeof feature === "object" && feature !== null;
}

function getIdsFromData(data: FeatureSourceState["data"]) {
	const features: unknown = data?.features;
	if (!Array.isArray(features)) {
		return undefined;
	}
	return features.filter(isFeatureEntry).map((feature) => feature.id);
}

function getFeaturesByIdFromData(data: FeatureSourceState["data"]) {
	const features: unknown = data?.features;
	const featuresById = Object.create(null) as Record<FeatureId, Feature>;
	for (const feature of Array.isArray(features) ? features : []) {
		if (isFeatureEntry(feature)) {
			featuresById[feature.id] ??= feature;
		}
	}
	return Object.keys(featuresById).length ? featuresById : undefined;
}

function withRestoredFeatureCollectionIndexes(
	change: Partial<FeatureSourceState>,
): Partial<FeatureSourceState> {
	const fingerprint = nextFeatureCollectionFeaturesKey(change.data);
	return {
		...change,
		featuresKey: fingerprint.key,
		featuresCount: fingerprint.count,
		ids: getIdsFromData(change.data ?? null),
		featuresById: getFeaturesByIdFromData(change.data ?? null),
	};
}

function normalizeFeatureSourceData(
	data: FeatureSourceState["data"],
): FeatureSourceState["data"] {
	if (!data?.features || data.type === "FeatureCollection") {
		return data;
	}

	return {
		...data,
		type: "FeatureCollection",
	};
}

function mergeSource(
	state: FeatureSourcesState,
	id: string,
	change: Partial<FeatureSourceState>,
): FeatureSourcesState {
	if (isEqual(state[id], change)) {
		return state;
	}

	return {
		...state,
		[id]: {...state[id], ...change} as FeatureSourceState,
	};
}

function normalizeFeatureSourceState(
	source: FeatureSourceState,
): FeatureSourceState {
	const data =
		source.data === undefined
			? null
			: normalizeFeatureSourceData(source.data);

	const fingerprint = nextFeatureCollectionFeaturesKey(data);

	return {
		...source,
		data,
		featuresKey: fingerprint.key,
		featuresCount: fingerprint.count,
		ids: getIdsFromData(data),
		featuresById: getFeaturesByIdFromData(data),
		lastUpdate: source.lastUpdate === undefined ? null : source.lastUpdate,
		lastActionType:
			source.lastActionType === undefined ? null : source.lastActionType,
	};
}

function shouldNormalizeFeatureSourceState(source: FeatureSourceState) {
	const data =
		source.data === undefined
			? null
			: normalizeFeatureSourceData(source.data);

	return (
		source.data === undefined ||
		source.data !== data ||
		(data?.features !== undefined && source.featuresKey === undefined) ||
		!isEqual(source.ids, getIdsFromData(data)) ||
		!isEqual(source.featuresById, getFeaturesByIdFromData(data)) ||
		source.lastUpdate === undefined ||
		source.lastActionType === undefined
	);
}

// Redux source objects are immutable. Once validated, the same object needs
// no further feature/index scans. Weak references also work across stores and
// time-travel without retaining old feature collections.
const normalizedFeatureSources = new WeakSet<FeatureSourceState>();

function normalizeFeatureSourcesState(
	state: FeatureSourcesState,
): FeatureSourcesState {
	let next = state;
	for (const [id, source] of Object.entries(state)) {
		// `undefined` entries are what `unset` leaves behind, nothing to normalize
		if (!source || normalizedFeatureSources.has(source)) {
			continue;
		}
		if (shouldNormalizeFeatureSourceState(source)) {
			if (next === state) {
				next = {...state};
			}
			const normalized = normalizeFeatureSourceState(source);
			normalizedFeatureSources.add(normalized);
			next[id] = normalized;
		} else {
			normalizedFeatureSources.add(source);
		}
	}
	return next;
}

function shouldClearXhrDataAfterConfigChange(
	oldSource: FeatureSourceState,
	nextSource: FeatureSourceState,
) {
	return (
		oldSource.type !== nextSource.type ||
		(nextSource.type === "xhr-json" && oldSource.url !== nextSource.url)
	);
}

function updateSourceData(
	state: FeatureSourcesState,
	id: string,
	reduceData: (data: FeatureSourceData) => FeatureSourceData,
	lastActionType?: string,
) {
	const source = ensureNonNullable(state[id]);
	const oldData = getSourceData(source);
	const newData = normalizeFeatureSourceData(reduceData(oldData));

	const fingerprint = nextFeatureCollectionFeaturesKey(newData);

	return mergeSource(state, id, {
		data: newData,
		featuresKey: fingerprint.key,
		featuresCount: fingerprint.count,
		ids: getIdsFromData(newData),
		featuresById: getFeaturesByIdFromData(newData),
		error: undefined,
		isLoading: false,
		lastUpdate: +new Date(),
		lastActionType: lastActionType,
		dataHistory: source.enableHistory ? nextDataHistory(source) : undefined,
	});
}

function reduceUncontrolledFeatureSourceChanges(
	state: FeatureSourcesState,
	oldState: FeatureSourcesState = {},
) {
	let next = state;
	for (const [id, source] of Object.entries(state)) {
		const oldSource = oldState[id];
		if (
			source &&
			oldSource &&
			oldSource !== source &&
			shouldClearXhrDataAfterConfigChange(oldSource, source)
		) {
			next = mergeSource(next, id, {
				data: null,
				featuresKey: undefined,
				featuresCount: undefined,
				ids: undefined,
				featuresById: undefined,
				error: undefined,
				// Retire the completion, but keep the token so the existing
				// refresh timer can load the replacement definition.
				isLoading: false,
				refreshPaused: undefined,
				lastUpdate: null,
				loadedAt: null,
				lastActionType: null,
				dataHistory: undefined,
			});
		}
	}

	for (const [id, source] of Object.entries(next)) {
		const oldSource = oldState[id];
		if (!source || !oldSource || oldSource.data === source.data) {
			continue;
		}

		// Generic set/merge can install data too. Retire an in-flight request
		// only for a real write, not a deep-equal copy made by legacy merge.
		if (source.isLoading && !isEqual(oldSource.data, source.data)) {
			next = mergeSource(next, id, {isLoading: false});
		}

		const fingerprint = nextFeatureCollectionFeaturesKey(source.data);
		if (
			source.featuresKey === fingerprint.key &&
			source.featuresCount === fingerprint.count
		) {
			continue;
		}

		next = mergeSource(next, id, {
			featuresKey: fingerprint.key,
			featuresCount: fingerprint.count,
		});
	}

	return next;
}

const emptyFeaturesArray: Array<Feature> = [];

// Actions that address an existing source by `id`. All but `LOAD_FEATURE_SOURCE`
// (which `load` only dispatches for existing sources) are ignored for ids that
// are not in the state, so that a source removed while one of them was queued
// or in flight is neither recreated nor causes an error.
const SOURCE_ADDRESSING_ACTION_TYPES = new Set<string>([
	EVICT_FEATURE_SOURCE_DATA,
	FEATURE_SOURCE_ERROR,
	LOAD_FEATURE_SOURCE_CANCELLED,
	LOAD_FEATURE_SOURCE_ERROR,
	FEATURE_SOURCE_DATA,
	LOAD_FEATURE_SOURCE_SUCCESS,
	PAUSE_FEATURE_SOURCE_REFRESH_UNTIL_NEXT_LOAD,
	FEATURE_SOURCE_DATA_UNDO,
	FEATURE_SOURCE_DATA_REDO,
	FEATURE_SOURCE_DATA_ADD_FEATURE,
	FEATURE_SOURCE_DATA_ADD_FEATURES,
	FEATURE_SOURCE_DATA_UPDATE_FEATURE,
	FEATURE_SOURCE_DATA_UPDATE_FEATURE_PROPERTY,
	FEATURE_SOURCE_DATA_UPDATE_FEATURES,
	FEATURE_SOURCE_DATA_UPDATE_FEATURE_GEOMETRY,
	FEATURE_SOURCE_DATA_REMOVE_FEATURE,
	FEATURE_SOURCE_DATA_REMOVE_FEATURES,
	FEATURE_SOURCE_DATA_REMOVE_ALL_FEATURES,
]);

/** Whether `id` names an own, defined source (not an inherited key). */
function hasSource(state: FeatureSourcesState, id: string) {
	return Object.hasOwn(state, id) && !!state[id];
}

type CombinedFeatureSourceBinding = {
	featureSourceNames: string[];
	unsubscribe: () => void;
};

function createCombinedSourceEqualityCompare() {
	let previousEqualValue: unknown;
	let nextEqualValue: unknown;

	return (previousValue: unknown, nextValue: unknown) => {
		if (previousValue === nextValue) {
			previousEqualValue = nextEqualValue = undefined;
			return true;
		}
		if (
			previousValue === previousEqualValue &&
			nextValue === nextEqualValue
		) {
			return true;
		}

		// The observer retains its last notified value after an equal write,
		// while the selector caches the replacement result. Reuse that pair's
		// equality until either immutable result changes.
		const equal = isEqual(previousValue, nextValue);
		previousEqualValue = equal ? previousValue : undefined;
		nextEqualValue = equal ? nextValue : undefined;
		return equal;
	};
}

export class FeatureSourcesController extends BaseController {
	#sourceLifetimes = new Map<string, object>();
	#combinedFeatureSourceBindings = new Map<
		string,
		CombinedFeatureSourceBinding
	>();

	#getSourceLifetime(id: string) {
		if (!hasSource(this.getState() as FeatureSourcesState, id)) {
			return;
		}

		const lifetime = this.#sourceLifetimes.get(id) ?? {};
		this.#sourceLifetimes.set(id, lifetime);
		return lifetime;
	}

	#queueSourceWrite(
		id: string,
		lifetime: object,
		action: Action,
		isActive?: () => boolean,
	) {
		this.dispatch(
			async<ThunkAction>((dispatch) => {
				if (
					this.#sourceLifetimes.get(id) === lifetime &&
					(isActive === undefined || isActive())
				) {
					dispatch(action);
				}
			}),
		);
	}

	queueSourceEdit(id: string, action: Action) {
		const lifetime = this.#getSourceLifetime(id);
		if (lifetime) {
			this.#queueSourceWrite(id, lifetime, action);
		}
	}

	override init() {
		const store = this.getStore();
		if (!store) {
			return;
		}

		this.syncCombinedFeatureSourceBindings();

		const controllerName = this.getName();
		observeState(
			store,
			(state) =>
				getCombinedFeatureSourceBindings(
					state[controllerName] as FeatureSourcesState,
				),
			() => this.syncCombinedFeatureSourceBindings(),
			isEqual,
		);
	}

	syncCombinedFeatureSourceBindings() {
		const sources = this.getState() as FeatureSourcesState;
		const activeIds = new Set<string>();

		for (const [id, source] of Object.entries(sources)) {
			if (source?.type !== "combined") {
				continue;
			}

			const featureSourceNames = source.featureSourceNames ?? [];
			activeIds.add(id);
			const existing = this.#combinedFeatureSourceBindings.get(id);
			if (
				existing &&
				isEqual(existing.featureSourceNames, featureSourceNames)
			) {
				continue;
			}

			existing?.unsubscribe();
			this.#combinedFeatureSourceBindings.set(id, {
				featureSourceNames,
				unsubscribe: this.bindCombinedFeatureSource(id, source),
			});
		}

		for (const [id, binding] of this.#combinedFeatureSourceBindings) {
			if (!activeIds.has(id)) {
				binding.unsubscribe();
				this.#combinedFeatureSourceBindings.delete(id);
			}
		}
	}

	bindCombinedFeatureSource(
		featureSourceId: string,
		source: FeatureSourceState,
	) {
		const controllerName = this.getName();
		const store = this.getStore();
		if (!store) {
			console.error(
				"Can't bind combined feature source: store is not set",
			);
			return () => undefined;
		}

		const selector = createCombinedFeatureSourceSelector(
			source.featureSourceNames ?? [],
			controllerName,
		);

		let active = true;
		const unsubscribe = getAndObserveState(
			store,
			selector,
			({data, error}) => {
				const action = setDataOrError(controllerName, featureSourceId, {
					data,
					error,
				});
				this.dispatch(
					async<ThunkAction>((dispatch) => {
						// The ID may already belong to a different source
						// when the async queue drains.
						if (active) {
							dispatch(action);
						}
					}),
				);
			},
			createCombinedSourceEqualityCompare(),
		);
		return () => {
			active = false;
			unsubscribe();
		};
	}

	/**
	 * Pipe selector changes to the current target or its first registration
	 * if initially absent. Deleting the target ends the binding. Call again
	 * to bind its replacement. The returned teardown cancels queued writes.
	 */
	bindFeatureSourceToStore(
		featureSourceId: string,
		selector: (state: State) => FeatureSourceState,
	) {
		const controllerName = this.getName();
		const store = this.getStore();
		if (!store) {
			console.error(
				"Can't bind feature source to store: store is not set",
			);
			return () => undefined;
		}

		let active = true;
		const isActive = () => active;
		let lifetime = this.#getSourceLifetime(featureSourceId);
		let previous = selector(store.getState());

		const unsubscribe = store.subscribe(() => {
			if (!active) {
				return;
			}
			const currentLifetime = this.#getSourceLifetime(featureSourceId);
			if (lifetime && lifetime !== currentLifetime) {
				unbind();
				return;
			}
			lifetime ??= currentLifetime;

			const next = selector(store.getState());
			if (next === previous) {
				return;
			}
			previous = next;
			if (lifetime) {
				this.#queueSourceWrite(
					featureSourceId,
					lifetime,
					setDataOrError(controllerName, featureSourceId, next),
					isActive,
				);
			}
		});

		function unbind() {
			active = false;
			unsubscribe();
		}
		return unbind;
	}

	override reduce(
		state: FeatureSourcesState = {},
		action: Action,
	): FeatureSourcesState {
		const featureSourceAction = action as FeatureSourcesControllerAction;

		// Completions are queued by async dispatch. Validate at reduction time,
		// after any intervening URL/type change, removal, edit or newer load.
		// Manually dispatched completion actions without a token stay compatible.
		if (
			(featureSourceAction.type === LOAD_FEATURE_SOURCE_SUCCESS ||
				featureSourceAction.type === LOAD_FEATURE_SOURCE_ERROR) &&
			featureSourceAction.requestId !== undefined &&
			(state[featureSourceAction.id]?.requestId !==
				featureSourceAction.requestId ||
				!state[featureSourceAction.id]?.isLoading)
		) {
			return state;
		}

		if (
			SOURCE_ADDRESSING_ACTION_TYPES.has(featureSourceAction.type) &&
			!hasSource(state, featureSourceAction.id)
		) {
			return state;
		}

		switch (featureSourceAction.type) {
			case LOAD_FEATURE_SOURCE:
				return mergeSource(state, featureSourceAction.id, {
					isLoading: true,
					refreshPaused: false,
					requestId: featureSourceAction.requestId,
					dataHistory: undefined,
				});

			case LOAD_FEATURE_SOURCE_CANCELLED: {
				const source = state[featureSourceAction.id];
				if (
					!source?.isLoading ||
					(featureSourceAction.requestId !== undefined &&
						source.requestId !== featureSourceAction.requestId)
				) {
					return state;
				}
				return mergeSource(state, featureSourceAction.id, {
					isLoading: false,
				});
			}

			case EVICT_FEATURE_SOURCE_DATA: {
				const source = state[featureSourceAction.id];
				if (!source || source.isLoading) {
					return state;
				}
				if (
					!featureSourceAction.force &&
					hasFeatureSourceLocalEdits(source)
				) {
					return state;
				}
				if (
					source.data === null &&
					source.featuresKey === undefined &&
					source.featuresCount === undefined &&
					source.ids === undefined &&
					source.featuresById === undefined &&
					source.dataHistory === undefined
				) {
					return state;
				}
				return mergeSource(state, featureSourceAction.id, {
					data: null,
					featuresKey: undefined,
					featuresCount: undefined,
					ids: undefined,
					featuresById: undefined,
					error: undefined,
					lastUpdate: null,
					loadedAt: null,
					lastActionType: null,
					dataHistory: undefined,
				});
			}

			case FEATURE_SOURCE_ERROR:
			case LOAD_FEATURE_SOURCE_ERROR:
				return mergeSource(state, featureSourceAction.id, {
					error: featureSourceAction.error,
					isLoading: false,
					dataHistory: undefined,
				});

			case FEATURE_SOURCE_DATA:
			case LOAD_FEATURE_SOURCE_SUCCESS:
				return mergeSource(
					updateSourceData(
						state,
						featureSourceAction.id,
						() => featureSourceAction.data,
						"DATA_LOADED",
					),
					featureSourceAction.id,
					{
						loadedAt:
							featureSourceAction.loadedAt === undefined
								? Date.now()
								: featureSourceAction.loadedAt,
					},
				);

			case PAUSE_FEATURE_SOURCE_REFRESH_UNTIL_NEXT_LOAD:
				return mergeSource(state, featureSourceAction.id, {
					refreshPaused: true,
				});

			case FEATURE_SOURCE_DATA_UNDO:
			case FEATURE_SOURCE_DATA_REDO: {
				const source = ensureNonNullable(state[featureSourceAction.id]);
				const undo =
					featureSourceAction.type === FEATURE_SOURCE_DATA_UNDO;
				if (!source.dataHistory?.[undo ? "past" : "future"].length)
					return state;
				return mergeSource(
					state,
					featureSourceAction.id,
					withRestoredFeatureCollectionIndexes(
						undo ? undoChange(source) : redoChange(source),
					),
				);
			}

			case FEATURE_SOURCE_DATA_ADD_FEATURE: {
				const {feature, options} = featureSourceAction;
				return updateSourceData(
					state,
					featureSourceAction.id,
					(oldData) => ({
						...oldData,
						features:
							options?.replacePrevious === true
								? [feature]
								: [...(oldData.features ?? []), feature],
					}),
					featureSourceAction.type,
				);
			}

			case FEATURE_SOURCE_DATA_ADD_FEATURES:
				return updateSourceData(
					state,
					featureSourceAction.id,
					(oldData) => ({
						...oldData,
						features: [
							...((oldData && oldData.features) || []),
							...featureSourceAction.features,
						],
					}),
					featureSourceAction.type,
				);

			case FEATURE_SOURCE_DATA_UPDATE_FEATURE:
				return updateSourceData(
					state,
					featureSourceAction.id,
					(oldData) => ({
						...oldData,
						features: !oldData.features
							? emptyFeaturesArray
							: oldData.features.map((oldFeature) =>
									oldFeature.id ===
									featureSourceAction.featureId
										? featureSourceAction.feature
										: oldFeature,
								),
					}),
					"UPDATE_FEATURE",
				);

			case FEATURE_SOURCE_DATA_UPDATE_FEATURE_PROPERTY:
				return updateSourceData(
					state,
					featureSourceAction.id,
					(oldData) => ({
						...oldData,
						features: !oldData.features
							? emptyFeaturesArray
							: oldData.features.map((oldFeature) =>
									oldFeature.id ===
									featureSourceAction.featureId
										? {
												...oldFeature,
												properties: {
													...oldFeature.properties,
													[featureSourceAction.propertyId]:
														featureSourceAction.value,
												},
											}
										: oldFeature,
								),
					}),
					"UPDATE_FEATURE_PROPERTY",
				);

			case FEATURE_SOURCE_DATA_UPDATE_FEATURES:
				return updateSourceData(
					state,
					featureSourceAction.id,
					(oldData) => {
						const features = oldData.features
							? [...oldData.features]
							: [];

						featureSourceAction.features.forEach(
							function handleUpdatedFeature(feature: Feature) {
								const index = features.findIndex(
									(f) => f.id === feature.id,
								);
								if (index > -1) {
									features[index] = feature;
								} else {
									features.push(feature);
								}
							},
						);

						return {
							...oldData,
							features: features,
						};
					},
					featureSourceAction.type,
				);

			case FEATURE_SOURCE_DATA_UPDATE_FEATURE_GEOMETRY:
				return updateSourceData(
					state,
					featureSourceAction.id,
					(oldData) => ({
						...oldData,
						features: !oldData.features
							? emptyFeaturesArray
							: oldData.features.map((oldFeature) =>
									oldFeature.id ===
									featureSourceAction.featureId
										? {
												...oldFeature,
												geometry:
													featureSourceAction.geometry,
											}
										: oldFeature,
								),
					}),
					featureSourceAction.type,
				);

			case FEATURE_SOURCE_DATA_REMOVE_FEATURE:
				return updateSourceData(
					state,
					featureSourceAction.id,
					(oldData) => ({
						...oldData,
						features: oldData.features
							? oldData.features.filter(
									(f) =>
										f.id !== featureSourceAction.featureId,
								)
							: emptyFeaturesArray,
					}),
					featureSourceAction.type,
				);

			case FEATURE_SOURCE_DATA_REMOVE_FEATURES:
				return updateSourceData(
					state,
					featureSourceAction.id,
					(oldData) => ({
						...oldData,
						features: oldData.features
							? oldData.features.filter(
									(f) =>
										!featureSourceAction.featureIds.includes(
											f.id,
										),
								)
							: emptyFeaturesArray,
					}),
					featureSourceAction.type,
				);

			case FEATURE_SOURCE_DATA_REMOVE_ALL_FEATURES:
				return updateSourceData(
					state,
					featureSourceAction.id,
					(oldData) => ({
						...oldData,
						features: emptyFeaturesArray,
					}),
					featureSourceAction.type,
				);

			default: {
				const next = reduceUncontrolledFeatureSourceChanges(
					normalizeFeatureSourcesState(baseReducer(state, action)),
					state,
				);
				if (next !== state) {
					for (const id of this.#sourceLifetimes.keys()) {
						if (!hasSource(next, id)) {
							this.#sourceLifetimes.delete(id);
						}
					}
				}
				return next;
			}
		}
	}
}
