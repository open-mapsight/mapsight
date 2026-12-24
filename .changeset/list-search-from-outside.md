---
"@mapsight/ui": patch
"@mapsight/ui-headless": patch
---

- The search field of the list no longer clears a search text that was set before the field appeared, for example on server-rendered pages. It also no longer reports such a text to analytics as a search of the visitor.
- A dialog that opens from a control on the map reacts to clicks.
- The tag filter no longer fails for groups with names such as `constructor`.
