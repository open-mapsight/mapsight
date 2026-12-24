---
"@mapsight/ui-headless": minor
"@mapsight/ui": minor
---

Tell the `tracking` handler when a feature source breaks (`sourceError`) and when it works again (`sourceRecovered`). Handlers that only expect searches have to check `event.type` now.
