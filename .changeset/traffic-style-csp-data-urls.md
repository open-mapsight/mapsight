---
"@mapsight/traffic-style": patch
---

Map symbols such as `museum` no longer need `blob:` in the `img-src` of a Content Security Policy. Under a strict policy, they stayed invisible, although the list showed their places. They now load through `data:` URLs, like the symbols in the list, so `img-src 'self' data:` is enough. If you added `blob:` only for these symbols, you can remove it.
