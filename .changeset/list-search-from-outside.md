---
"@mapsight/core": patch
"@mapsight/ui": patch
"@mapsight/ui-headless": patch
---

- The search field of the list no longer clears a search text that was set before the field appeared, for example on server-rendered pages. It also no longer reports such a text to analytics as a search of the visitor.
- A dialog that opens from a control on the map reacts to clicks.
- The tag filter and the counts of the tag switcher no longer fail for groups and tags with names such as `constructor`.
- The options of the list also offer to reset the filters if the chosen tags belong to another source than that of the tag switcher.
- If the link to a place cannot be copied, the dialog says so. Before, only screen readers got the message.
