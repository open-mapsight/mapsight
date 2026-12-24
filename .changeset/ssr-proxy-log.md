---
"@mapsight/ssr-sidecar": patch
---

The startup log no longer contains the user name and password of the proxy, only its address. If your proxy has a password, consider changing it, because older logs may contain it.

When a render fails, the log now contains the request id and the original error. The client still only gets "render failed".
