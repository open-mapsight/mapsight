import {z} from "zod";

/**
 * `[code, definition]` defines a projection for proj4 and OpenLayers, for
 * example `["EPSG:25832", "+proj=utm +zone=32 +ellps=GRS80 +units=m +no_defs"]`.
 * A code alone must already be defined.
 */
export const projectionsConfigSchema = z.array(
	z.union([z.string(), z.tuple([z.string(), z.string()])]),
);

export type ProjectionsConfig = z.infer<typeof projectionsConfigSchema>;
