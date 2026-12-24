import {isDevelopment} from "@mapsight/core/lib/helpers/isDevelopment";
import {
	formatConfigProblems,
	formatZodError,
	validateConfig,
} from "@mapsight/core/schema";

import {findConfigProblems} from "./find-config-problems";
import {type MapsightConfig, mapsightConfigSchema} from "./index";

export {formatZodError};

/**
 * Checks a config against the schema. In development it also warns about
 * probable mistakes that the schema accepts, see `findConfigProblems()`.
 */
export function validateMapsightConfig(
	config: unknown,
	{
		isPartial,
		...options
	}: {
		strict?: boolean;
		context?: string;
		/** The config updates an existing state and may refer to it. */
		isPartial?: boolean;
	} = {},
): Partial<MapsightConfig> {
	const validatedConfig = validateConfig(
		mapsightConfigSchema,
		config,
		options,
	);

	if (isDevelopment()) {
		const problems = findConfigProblems(config, {isPartial});
		if (problems.length > 0) {
			console.warn(
				"[mapsight] Please check this config:",
				formatConfigProblems(problems, options.context),
			);
		}
	}

	return validatedConfig;
}
