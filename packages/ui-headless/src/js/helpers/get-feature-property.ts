import type {MapsightUiFeature, MapsightUiFeatureProperty} from "../types";
import getPath from "./get-path";

/**
 * Gets the property value by key, falling back to the specified fallback if value is not defined.
 */
export default function getFeatureProperty(
	feature: MapsightUiFeature,
	key: MapsightUiFeatureProperty,
	fallback: unknown = null,
) {
	return getPath(feature, ["properties", key], fallback);
}
