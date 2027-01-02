import type Feature from "ol/Feature";

import middleCoordinate from "../coordinates/middleCoordinate";
import getCentroid from "../feature/getCentroid";
import {isNonNullable} from "../internal/nonNullable";

export default function getCentroidForFeatures(features: Array<Feature>) {
	return middleCoordinate(features.map(getCentroid).filter(isNonNullable));
}
