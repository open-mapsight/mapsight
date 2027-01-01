import type {FeatureSourceDataHistory} from "@/lib/feature-sources/lib/history";
import type {
	FeatureSourceConfig,
	FeatureSourcesConfig,
} from "@/lib/feature-sources/schema";
import type {Feature, FeatureId} from "@/types";

export type {FeatureSourceConfig, FeatureSourcesConfig};

export type FeatureSourceData = {
	type?: "FeatureCollection";
	/** Optional legacy GeoJSON CRS, read by OL before the source fallback projection. */
	crs?: unknown;
	features?: Array<Feature>;
};

export type FeatureSourceType = FeatureSourceState["type"];

export interface FeatureSourceState extends FeatureSourceConfig {
	data: FeatureSourceData | null;
	/** Fingerprint of `data.features` and `crs`; unchanged when only collection metadata polls. */
	featuresKey?: string;
	/** `data.features.length` at the last write. */
	featuresCount?: number;
	ids?: Array<FeatureId>;
	featuresById?: Record<FeatureId, Feature>;
	error?: string;
	/** Last change of `data`, by a load or by an edit. */
	lastUpdate: number | null;
	/**
	 * When `data` was fetched from the server or passed to `setData()`. Edits do
	 * not change it. Empty if the data was part of the configuration.
	 */
	loadedAt?: number | null;
	lastActionType: string | null;
	isLoading?: boolean;
	requestId?: number;
	refreshPaused?: boolean;
	dataHistory?: FeatureSourceDataHistory;
}

export type FeatureSourceConfigState = FeatureSourceConfig &
	Partial<
		Pick<
			FeatureSourceState,
			"data" | "ids" | "featuresById" | "lastUpdate" | "lastActionType"
		>
	>;

export type FeatureSourcesConfigState = Record<
	string,
	FeatureSourceConfigState
>;

export type FeatureSourcesState = Record<string, FeatureSourceState>;

export type FeatureSourceDataSnapshot = {
	data: FeatureSourceState["data"];
	lastUpdate: number | null;
	lastActionType: string | null;
};
