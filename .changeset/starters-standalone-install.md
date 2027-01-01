---
"mapsight-host-starter": patch
"mapsight-next-starter": patch
"mapsight-vite-spa-starter": patch
---

A copied starter installs with pnpm 11 and newer, and `npm audit` and `pnpm audit` no longer report advisories. pnpm stopped because nothing said whether the install script of `@parcel/watcher` may run. The advisories are in versions of `css-select`, `css-what` and `domutils` that `svgo` still asks for. If you copied a starter earlier, take over `overrides` from `package.json` for npm, or the whole `pnpm-workspace.yaml` for pnpm.
