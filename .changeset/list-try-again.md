---
"@mapsight/ui": patch
---

"Try again" in a list that could not be loaded now sends a new request. Before, the button had no effect. For a combined source, it loads the sources that failed. Clicking it several times does not send further requests while a source is loading.
