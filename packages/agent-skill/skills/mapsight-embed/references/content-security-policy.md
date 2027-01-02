# Content Security Policy

## Enough for a map

If the map files, tiles and data come from the same server as the page:

```http
Content-Security-Policy: default-src 'self'; img-src 'self' data:; object-src 'none'
```

`data:` is there for symbols that Mapsight draws in the browser. A map needs neither `'unsafe-inline'` nor `'unsafe-eval'`, and no `blob:` in `script-src`.

Tiles, data or fonts from another server, WebGL layers and MapLibre can need more. Look them up in the [table by feature](https://github.com/open-mapsight/mapsight/blob/main/docs/integration/CMS_PHP.md#content-security-policy).

## If the policy blocks something

| Blocked                                  | Change                                                                                                                                                                        |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The inline script                        | Start the map with [boot.js](embed-markup.md). If the build cannot change, give the script a nonce                                                                            |
| `boot.js` or files that it loads         | Allow their folder with a slash at the end, for example `https://www.example.com/mapsight/plan/assets/`                                                                       |
| A `blob:` image, and symbols are missing | Update `@mapsight/traffic-style`. Versions up to 5.10.2 load symbols this way. If there is no newer one yet, allow `blob:` in `img-src` until then. Images cannot run scripts |
| A `blob:` worker                         | Add `worker-src 'self' blob:`. Without `worker-src`, browsers use `script-src`, and `blob:` there would also allow scripts                                                    |

Only the most specific directive counts: `script-src-elem` before `script-src` before `default-src`. Extend the ones that the policy already has. If the page has several policies, in the header or in `<meta>` elements, every single one has to allow the request.

## Nonces and hashes

- **A nonce has to be new for every response.** Shared caches must not store the page.
- **A nonce on a module also covers the files that it imports.** In stylesheets it does not cover `@import`. `mapsight.css` imports another file, so it needs its folder in `style-src`.
- **A hash covers one file.** `boot.js` loads more files, so allow their folder, too.
- **`'strict-dynamic'` needs a nonce.** With a hash, Chromium and Firefox block the files that `boot.js` loads.

## Two harmless reports

The map works without what the browser blocks here:

- `eval` in `script-src`: the Zod library tests once whether it is allowed.
- A `<style>` element in `style-src-elem`: React Aria adds it when a menu opens.

## Introduce a policy

1. Try it out without changing the server: `mapsight-verify <address> --csp "<policy>"`, or `csp` in the tool.
2. Send it as `Content-Security-Policy-Report-Only`, and use all functions of the map.
3. Enforce it when only the two harmless reports are left.
