---
"@mapsight/ui": patch
---

`createOptions.tracking: false` now turns off all Matomo events. Before, it only stopped searches: selected features, fullscreen changes and time filter use were still added to `window._paq`.
