import type OlLayer from "ol/layer/Layer";

import type {VectorFeatureSource} from "@/lib/map/lib/VectorFeatureSource";

export * from "./state";

export type VectorFeatureSourceLayer = OlLayer<VectorFeatureSource>;

// NOTE: this is an empty interface on purpose it is meant to be extended
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface LayerStyleProps {}

export type LayerStyleState = string | LayerStyleProps;
