# @mapsight/ol-bitmap

## 0.1.0

### Minor Changes

- b4e8f18: Add `@mapsight/ol-bitmap` (beta): render OpenLayers Canvas-2D maps to PNG on Node without a browser. The `@mapsight/ol-bitmap/worker` entry point runs renders in a pool of crash-isolated child processes, with an outbound-request allowlist, memory caps and hard deadlines, so long-lived HTTP and SSR servers never load the native canvas addon. The API may still change before 1.0.
