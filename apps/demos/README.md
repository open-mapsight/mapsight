# `@mapsight/demos`

Developer demos for contributors: UI components, count aggregation, the icon
catalog, and runtime icons. This private workspace app is deployed at
<https://preview.open-mapsight.org>. Curated examples live separately at the
[Mapsight showcase](https://showcase.open-mapsight.org).

## Commands

From the monorepo root:

```bash
pnpm --filter @mapsight/demos dev
pnpm --filter @mapsight/demos build
pnpm --filter @mapsight/demos start
```

- `dev` — compile demo vector styles, copy traffic-style icons, then start Vite
- `build` — production Vite build (after style compile + icon copy)
- `start` — preview the production build

## Example gallery

Open `/examples` to browse 120 examples in ten topics. Custom interfaces come first.
Choose a UI component to find examples across topics, or press `/` to search by
feature, package, API or example number. Start with `/examples/81` for a custom
sidebar, `/examples/82` for a booking button or `/examples/86` for a theme switch.

Each card links to both the live example and its code. **Code** highlights Mapsight
components, hooks, actions and selectors. **Jump to** finds their uses in the
selected file. **Run locally** lists the project files and setup notes.
Download and unzip the project, then run `pnpm install` and `pnpm dev` with
Node.js 24. Edit `src/Example.tsx` to change the example. The data is illustrative.
Street basemaps need network access. The sensor examples use a local mock API.

To export a sharing image, open the dedicated page at `/examples/81/og`.
Add `?capture=1` for the 1200 × 630 frame without the download controls.

To add an example, default-export a React component from a numbered TSX
file in `src/examples/demos/tNN/`. Give it a matching slug in
`src/examples/manifests/tNN.ts`. Vite loads the component and the source
from the same path. Keep helpers beside the demo and use relative imports
so they travel with the ZIP. For custom vector styles, include the Sass
module in `src/vector-styles/examples.scss` and list its name in
`vectorStyles` in the manifest.

Run `pnpm --filter @mapsight/demos test:e2e e2e/examples.spec.ts` to check
the gallery, downloads and sharing frame.

See also [React SPA integration](../../docs/integration/REACT_SPA.md) and the [documentation hub](../../docs/README.md).
