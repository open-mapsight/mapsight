import type {FeatureSourceData} from "@/lib/feature-sources/types";

export type NoopLoaderState = {
	data?: FeatureSourceData | null;
};

/** Not a failure: the host or a plugin fills such a source later. */
export const NO_DATA = "no data";

export async function load(
	state: NoopLoaderState,
): Promise<FeatureSourceData | undefined> {
	if (state.data?.features) {
		return Promise.resolve(state.data);
	}

	await Promise.resolve();
	await Promise.reject(NO_DATA);
}
