import type {MapsightStyleFunction} from "@mapsight/lib-ol/style/styleFunction";

import compiledStyle from "../../generated/mapsight-vector-styles/examples.js";

/** Compiled from src/vector-styles/examples.scss by the project's style script. */
export const examplesStyle: MapsightStyleFunction = compiledStyle;

/** Raster and WebGL layers do not use the canvas vector style function. */
export const noopStyle: MapsightStyleFunction = () => [];
