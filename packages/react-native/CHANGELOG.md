# @mapsight/react-native

## 0.1.1

### Patch Changes

- Updated dependencies [`7774065`]:
    - `@mapsight/ui-headless@0.2.0 → 0.3.0` (minor)
    - `@mapsight/maplibre@0.1.1 → 0.1.2` (patch)

## 0.1.0

### Minor Changes

- 333c2c8: Add a store-backed feature editor with drawing, vertex editing, translation, deletion, transient previews and history. MapLibre GL JS supports mouse drags and keyboard controls. Both MapLibre targets support tapping to place geometry. Core now ignores empty history commands, clears redo after a new edit and supports replacing a collection in a single local edit.
- 333c2c8: Add a MapLibre Native map and virtualized React Native feature list for headless stores. Allow the React 19.3.0 patch used by React Native 0.88 hosts.

### Patch Changes

- 333c2c8: Expose a React-free runtime and memoized feature lists. Share filtering, pagination and selection actions with React Native. Support centering and keeping features visible on resize in both MapLibre adapters.
- Updated dependencies [`2ce68fe`, `3cf3338`, `3817457`, `fa66ef5`, `44114bf`, `333c2c8`, `57f74cd`, `dafb930`, `9ad9522`, `67ca1c4`]:
    - `@mapsight/ui-headless@0.1.0 → 0.2.0` (minor)
    - `@mapsight/maplibre@0.0.0 → 0.1.0` (minor)
