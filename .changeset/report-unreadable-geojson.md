---
"@mapsight/core": patch
---

A feature with an invalid geometry no longer hides its whole layer. The map leaves out only the features it cannot read and names them in a console warning. Before, nothing was shown and nothing was logged.
