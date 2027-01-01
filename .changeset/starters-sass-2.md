---
"mapsight-host-starter": patch
"mapsight-next-starter": patch
"mapsight-vite-spa-starter": patch
---

Install with Sass 2. `breakpoint-sass`, Vite and Next.js work with it, but they only list Sass 1 as a peer dependency, so npm stopped with `ERESOLVE`. The starters now allow Sass 2 for these packages, in `overrides` for npm and in `peerDependencyRules` for pnpm. To use Sass 2 in a starter that you copied earlier, take over both settings.
