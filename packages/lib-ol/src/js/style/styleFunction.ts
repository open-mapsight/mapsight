import type {FeatureLike} from "ol/Feature";
import type Style from "ol/style/Style";

import type {StyleFunctionOptions} from "./createCachedStyleFunction";

export const STYLE_ENV_FIELD_NAME = "style";

// TODO: I dont really like this (here). Can we find a better way of
//    defining the style function props/env?
type StatePrimitive = string | number | boolean | null | undefined;
type StateObject = {[key: string]: StateValue};
type StateArray = StateValue[];
type StateValue = StatePrimitive | StateObject | StateArray;

export type MapsightStyleFunctionEnv = {
	[k: string]: StateValue;
	[STYLE_ENV_FIELD_NAME]?: string;
};
export type MapsightStyleFunctionProps = {
	[k: string]: StateValue;
};

export type MapsightStyleFunction = ((
	env: MapsightStyleFunctionEnv,
	feature: FeatureLike,
) => Array<Style> | Style | undefined) & {
	/** Compiled selector / `attr()` keys. `false` = hash every prop (do not copy all on modify). */
	allowedProps?: Array<string> | false;
};

export const createPropsFilter = (
	allowedProps: StyleFunctionOptions["allowedProps"] = [],
) =>
	allowedProps === false
		? (props: MapsightStyleFunctionProps) => props
		: function filterProps(props: MapsightStyleFunctionProps) {
				const filteredProps: MapsightStyleFunctionProps = {};
				for (const key of allowedProps) {
					if (
						Object.prototype.hasOwnProperty.call(props, key) &&
						props[key] !== undefined
					) {
						filteredProps[key] = props[key];
					}
				}

				return filteredProps;
			};
