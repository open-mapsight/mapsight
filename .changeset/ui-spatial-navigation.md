---
"@mapsight/ui": minor
"@mapsight/ui-headless": minor
---

Add the opt-in `SpatialNavigationControl` ("Explore by direction", `@mapsight/ui/components/spatial-navigation`). Arrow keys move to the nearest visible point feature in that screen direction, Home to the one nearest the map centre, Page Down/Up through features at the same location, and Enter opens the details through the standard feature selection, with focus returning to the control when they close. Moves set `preselect`, mirror the feature into `highlight` (`markSelection`) so the map marks it, and are announced in a polite live region with name, direction (screen and compass on rotated maps), distance and counts. Keys outside the control keep their behaviour. English and German strings are included under `ui.spatial-navigation.*`; `useSpatialNavigation` exposes the state and actions for custom UIs. `useFeatureListFeatureSource` takes the name of the feature sources controller as its second argument.
