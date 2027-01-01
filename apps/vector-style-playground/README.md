# `@mapsight/vector-style-playground`

Live editor for Mapsight vector styles. Change the SCSS of a small synthetic
map and see why each feature is drawn the way it is: matching rules, winning
and overridden declarations with their source lines, warnings, and the
generated JavaScript with and without diagnostics.

## Commands

From the monorepo root:

```bash
pnpm --filter @mapsight/vector-style-playground start
pnpm --filter @mapsight/vector-style-playground test
pnpm --filter @mapsight/vector-style-playground test:e2e
```

- `start` — build the workspace packages it needs, then start Vite at <http://127.0.0.1:5179>
- `test` — unit tests; they need the built packages, too
- `test:e2e` — build the packages, then run the browser tests

## Only use styles that you trust

A style can contain JavaScript, for example in `calc()`, and the playground runs
it in the page. That is why you have to allow editing first. The dev server only
listens on this computer and only compiles for its own page. Sass can only load
files from `src/fixtures`.

Each style is compiled in a worker thread. The playground stops it after 5
seconds or at 512 MB of memory, for example if a loop never ends.

See the [vector style compiler](../../packages/vector-style-compiler/README.md)
for the style language and the diagnostics API.
