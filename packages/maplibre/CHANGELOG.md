# @mapsight/maplibre

## 0.1.0

### Minor Changes

- 333c2c8: Add a store-backed feature editor with drawing, vertex editing, translation, deletion, transient previews and history. MapLibre GL JS supports mouse drags and keyboard controls. Both MapLibre targets support tapping to place geometry. Core now ignores empty history commands, clears redo after a new edit and supports replacing a collection in a single local edit.
- 333c2c8: Add shared MapLibre layer and camera support and an optional GL JS renderer. Use shared headless navigation defaults for camera commands, feature fits and the show-on-map action. Preserve the concrete WMS projection type so a layer with a string projection can be passed directly to the headless map builder.
- 333c2c8: Compile Mapsight vector styles into standalone declarations and render them on MapLibre GL JS and MapLibre Native. The new `vectorStyle` option supports feature attributes, zoom, interaction states, grouped symbols, sprite resolution and labels.

### Patch Changes

- 333c2c8: Expose a React-free runtime and memoized feature lists. Share filtering, pagination and selection actions with React Native. Support centering and keeping features visible on resize in both MapLibre adapters.
- Updated dependencies [`333c2c8`]:
    - `@mapsight/core@14.9.0 → 14.10.0` (minor)
    - `@mapsight/ui-headless@0.1.0 → 0.2.0` (minor)
