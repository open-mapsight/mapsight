import {createContext} from "react";

/** False for an instance created with `tracking: false`. */
export const MatomoEnabledContext = createContext(true);
MatomoEnabledContext.displayName = "MatomoEnabledContext";
