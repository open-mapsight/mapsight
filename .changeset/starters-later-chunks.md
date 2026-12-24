---
"mapsight-host-starter": patch
"mapsight-vite-spa-starter": patch
"@mapsight/demos": patch
---

Dialogs and menus stay out of the first load. The vendor group in the Vite config also matched `react-modal` and `react-aria`; with `tags: ["$initial"]` it only takes what the page needs at the start. If you copied a starter earlier, add that line, too. It needs Vite 8.1 or newer.
