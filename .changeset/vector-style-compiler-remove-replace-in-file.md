---
"@mapsight/vector-style-compiler": patch
---

Use `node:fs/promises` instead of `replace-in-file` in the README update script to remove the transitive dependency on `glob@14.0.9`.
