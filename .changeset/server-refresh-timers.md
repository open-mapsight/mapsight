---
"@mapsight/ui": patch
---

Feature sources with `doRefresh` and `timer` no longer refresh on a server that simulates a `window`, for example with `@mapsight/core/env/ssr-simulated-browser`. Before, each instance that `nodeEmbed` created kept requesting its data after the page was rendered, and stayed in memory until the process ended. Servers without a `window` never refreshed, and nothing changes in the browser.

If your server keeps one instance for many pages and relies on the refreshing, switch it on again with `embed.store?.dispatch(resumeRefresh())` from `@mapsight/core/lib/feature-sources/actions`. If you call `create()` yourself on such a server, pass `true` as its last argument, `isServer`, to get the fix.
