---
"@mapsight/core": minor
"@mapsight/ui": patch
---

Refreshing feature sources (`xhrJsonRefreshing`, `doRefresh` with `timer`) now fetch at the configured interval. Before, small sources fetched only every second time, larger ones often stopped after the first response, and sources whose responses took longer than the interval never showed data. **Expect at least twice as many requests as before**, and check that the configured intervals suit your server.

A refresh waits for a running request of its source, for at most a minute.

`<Instance>` stops the refreshing of its sources when it unmounts. New actions `suspendRefresh()` and `resumeRefresh()` do the same for stores that a host creates itself.
