---
"@mapsight/lib-redux": patch
---

Keep the newest state as the baseline when a listener dispatches during an uncontrolled change notification, so observers no longer report a stale change on the next action.
