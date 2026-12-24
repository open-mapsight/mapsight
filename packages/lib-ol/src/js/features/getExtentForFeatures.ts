import type Feature from "ol/Feature";

import combineExtents from "../extents/combineExtents";
import getExtent from "../feature/getExtent";
import {isNonNullable} from "../internal/nonNullable";

export default function getExtentForFeatures(features: Array<Feature>) {
	return combineExtents(features.map(getExtent).filter(isNonNullable));
}
