---
"@mapsight/ui-headless": minor
"@mapsight/ui": minor
---

**Security: check this if you render on the server with `renderAsync()`.** The server now loads feature details (`detailsUrl`) only from the origin of `createOptions.baseUrl`. If your details come from another origin, list it:

```ts
createOptions: {
	baseUrl: "https://www.example.org",
	detailsUrlOrigins: ["https://data.example.org"],
}
```

Details from origins that are not listed are missing in the server's HTML, and the browser loads them after hydration. For that, the other origin needs CORS headers. The server logs the origin once. `dangerouslyAllowAnyDetailsUrlOrigin: true` allows every origin, for hosts that control the data of all feature sources.

This also applies to headless stores without a `window`, such as in Node scripts: the state holds no details from other origins.

The server also follows at most 5 redirects, each to an allowed origin, and stops after 1 MB or 10 seconds. Browsers work as before.
