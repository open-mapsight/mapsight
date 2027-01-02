# Mapsight

![Mapsight logo above the line "Maps that fit your site. Choices that stay yours." with the note "Developed in Germany."](docs/assets/brand/org-header-en.png)

[![CI](https://github.com/open-mapsight/mapsight/actions/workflows/ci.yml/badge.svg)](https://github.com/open-mapsight/mapsight/actions/workflows/ci.yml)

Mapsight is a framework for building map applications with React. Web maps use OpenLayers by default. The same state can
also drive MapLibre maps in the browser and in React Native.

## Package overview

<table>
<colgroup>
<col width="290">
</colgroup>
<thead>
<tr>
<th align="left" width="290">Package</th>
<th align="left">Description</th>
</tr>
</thead>
<tbody>
<tr>
<td><nobr>⛓️ <strong><code>core</code></strong></nobr><br><nobr><a href="https://www.npmjs.com/package/@mapsight/core"><img alt="NPM Version" src="https://img.shields.io/npm/v/%40mapsight%2Fcore?style=flat"></a> | <a href="packages/core/README.md">README</a></nobr></td>
<td><strong>Mapsight Core (Redux Store)</strong><br>The core of Mapsight, providing the Redux store and the core architecture (controllers, base actions, redux devtools).</td>
</tr>
<tr>
<td><nobr>🖥️ <strong><code>ui</code></strong></nobr><br><nobr><a href="https://www.npmjs.com/package/@mapsight/ui"><img alt="NPM Version" src="https://img.shields.io/npm/v/%40mapsight%2Fui?style=flat"></a> | <a href="packages/ui/README.md">README</a></nobr></td>
<td><strong>Default UI (React)</strong><br>The default UI and component library with maps, lists, filters, switchers, etc. Mapsight UI allows you to compose your own UI from the provided components or use a default UI with some configuration and customizations.</td>
</tr>
<tr>
<td><nobr>🧩 <strong><code>ui-headless</code></strong></nobr><br><nobr><a href="https://www.npmjs.com/package/@mapsight/ui-headless"><img alt="NPM Version" src="https://img.shields.io/npm/v/%40mapsight%2Fui-headless?style=flat"></a> | <a href="packages/ui-headless/README.md">README</a></nobr></td>
<td><strong>Headless UI state (React, no DOM)</strong><br>The state, selectors, config builders, filters, i18n and React hooks behind <code>@mapsight/ui</code>, without browser DOM, React DOM or OpenLayers imports. Use it to drive a custom or native renderer from the same Redux store.</td>
</tr>
<tr>
<td><strong><a href="packages/maplibre/README.md"><code>maplibre</code></a></strong></td>
<td><strong>MapLibre renderer</strong><br>Shared GeoJSON and raster layers, camera and selection handling, with an optional WebGL 2 browser map.</td>
</tr>
<tr>
<td><strong><a href="packages/react-native/README.md"><code>react-native</code></a></strong></td>
<td><strong>React Native components</strong><br>MapLibre Native map and virtualized feature list for iOS and Android using a shared headless store.</td>
</tr>
<tr>
<td><nobr>🎨 <strong><code>traffic-style</code></strong></nobr><br><nobr><a href="https://www.npmjs.com/package/@mapsight/traffic-style"><img alt="NPM Version" src="https://img.shields.io/npm/v/%40mapsight%2Ftraffic-style?style=flat"></a> | <a href="packages/traffic-style/README.md">README</a></nobr></td>
<td><strong>Default style package (icons and vector styles)</strong><br>The default style package with icons and vector styles, tailored for traffic applications, but also provides a set of general POI styles and icons, suitable for various use cases.</td>
</tr>
<tr>
<td><nobr>✏️ <strong><code>vector-style-compiler</code></strong></nobr><br><nobr><a href="https://www.npmjs.com/package/@mapsight/vector-style-compiler"><img alt="NPM Version" src="https://img.shields.io/npm/v/%40mapsight%2Fvector-style-compiler?style=flat"></a> | <a href="packages/vector-style-compiler/README.md">README</a></nobr></td>
<td><strong>CSS → OL StyleFunction compiler</strong><br>The vector style compiler is a tool that converts a subset of CSS styles into a multi-layer cached efficient OpenLayers style function, letting you style based on zoom, feature properties, environment, and more. It also allows you to freely add more geometries based on the base features to build complex vector objects.</td>
</tr>
<tr>
<td><nobr>🖼️ <strong><code>ol-bitmap</code></strong></nobr><br><nobr><a href="https://www.npmjs.com/package/@mapsight/ol-bitmap"><img alt="NPM Version" src="https://img.shields.io/npm/v/%40mapsight%2Fol-bitmap?style=flat"></a> | <a href="packages/ol-bitmap/README.md">README</a></nobr></td>
<td><strong>OpenLayers → PNG (Node)</strong><br>Render a Canvas-2D OpenLayers map to a PNG on Node without a browser. Reuse one renderer and queue vector features, or isolate renders in a worker pool. Not the HTML embed sidecar. Beta.</td>
</tr>
<tr>
<td><nobr>📦 <strong><code>vite-host-embed</code></strong></nobr><br><nobr><a href="https://www.npmjs.com/package/@mapsight/vite-host-embed"><img alt="NPM Version" src="https://img.shields.io/npm/v/%40mapsight%2Fvite-host-embed?style=flat"></a> | <a href="packages/vite-host-embed/README.md">README</a></nobr></td>
<td><strong>Host embed Vite plugin</strong><br>Lib-mode post-build finalize, HTML snippet markers (<code>snippetSources</code>), dev deploy-path aliases, snippet preview.</td>
</tr>
<tr>
<td><nobr>📦 <strong><code>vite-count-aggregator-embed</code></strong></nobr><br><nobr><a href="https://www.npmjs.com/package/@mapsight/vite-count-aggregator-embed"><img alt="NPM Version" src="https://img.shields.io/npm/v/%40mapsight%2Fvite-count-aggregator-embed?style=flat"></a> | <a href="packages/vite-count-aggregator-embed/README.md">README</a></nobr></td>
<td><strong>Count-aggregator CMS Vite plugin</strong><br>App-shell post-build finalize — assets-only deploy tree + paste-ready snippet for <code>@mapsight/count-aggregator-ui</code>.</td>
</tr>
<tr>
<td><nobr>🌐 <strong><code>lib-ol</code></strong></nobr><br><nobr><a href="https://www.npmjs.com/package/@mapsight/lib-ol"><img alt="NPM Version" src="https://img.shields.io/npm/v/%40mapsight%2Flib-ol?style=flat"></a> | <a href="packages/lib-ol/README.md">README</a></nobr></td>
<td><strong>OpenLayers utilities</strong><br>This package contains utilities for working with OpenLayers.</td>
</tr>
<tr>
<td><nobr>⚛️ <strong><code>lib-redux</code></strong></nobr><br><nobr><a href="https://www.npmjs.com/package/@mapsight/lib-redux"><img alt="NPM Version" src="https://img.shields.io/npm/v/%40mapsight%2Flib-redux?style=flat"></a> | <a href="packages/lib-redux/README.md">README</a></nobr></td>
<td><strong>Redux utilities</strong><br>This package contains utilities for working with Redux.</td>
</tr>
<tr>
<td><nobr>📊 <strong><code>count-aggregator-api</code></strong></nobr><br><nobr><a href="https://www.npmjs.com/package/@mapsight/count-aggregator-api"><img alt="NPM Version" src="https://img.shields.io/npm/v/%40mapsight%2Fcount-aggregator-api?style=flat"></a> | <a href="packages/count-aggregator-api/README.md">README</a></nobr></td>
<td><strong>Count aggregator API client</strong><br>OpenAPI contract, Zod schemas, and typed HTTP client for Mapsight count-aggregator station metadata and aggregated count data.</td>
</tr>
<tr>
<td><nobr>📈 <strong><code>count-aggregator-ui</code></strong></nobr><br><nobr><a href="https://www.npmjs.com/package/@mapsight/count-aggregator-ui"><img alt="NPM Version" src="https://img.shields.io/npm/v/%40mapsight%2Fcount-aggregator-ui?style=flat"></a> | <a href="packages/count-aggregator-ui/README.md">README</a></nobr></td>
<td><strong>Count aggregator UI (React)</strong><br>Embeddable wizard, time-series charts, and export links. CMS app-shell embed via <a href="packages/vite-count-aggregator-embed/README.md"><code>vite-count-aggregator-embed</code></a>.</td>
</tr>
<tr>
<td><nobr>🛰️ <strong><code>ssr-sidecar</code></strong></nobr><br><nobr><a href="https://www.npmjs.com/package/@mapsight/ssr-sidecar"><img alt="NPM Version" src="https://img.shields.io/npm/v/%40mapsight%2Fssr-sidecar?style=flat"></a> | <a href="packages/ssr-sidecar/README.md">README</a></nobr></td>
<td><strong>HTML embed SSR sidecar (Node 24)</strong><br>Generic <code>GET /health</code>, <code>POST /v1/render</code>, <code>POST /v1/og</code>, and <code>POST /purge</code> process. Hosts pull <code>ghcr.io/open-mapsight/ssr-sidecar</code> and bind-mount their <code>render.js</code>. npm <code>beta</code> is for image builds and tests.</td>
</tr>
<tr>
<td><nobr>♿ <strong><code>a11y-audit</code></strong></nobr><br><nobr><a href="https://www.npmjs.com/package/@mapsight/a11y-audit"><img alt="NPM Version" src="https://img.shields.io/npm/v/%40mapsight%2Fa11y-audit?style=flat"></a> | <a href="packages/a11y-audit/README.md">README</a></nobr></td>
<td><strong>Accessibility audit CLI</strong><br>Rerunnable Playwright accessibility audit (axe-core plus keyboard, dialog, map, language, text-spacing, and reflow checks) with ownership attribution, baselines, and a WCAG coverage matrix. Beta.</td>
</tr>
<tr>
<td><nobr>🧭 <strong><code>agent-skill</code></strong></nobr><br><nobr><a href="packages/agent-skill/README.md">README</a></nobr></td>
<td><strong>Agent Skill and page checker</strong><br>Guides coding agents that put Mapsight maps into CMS pages. <code>mapsight-verify</code> checks embed markup, Content Security Policy, and basic accessibility of a page, as a command or an MCP server. Prototype, not on npm.</td>
</tr>
</tbody>
</table>

## Applications

<table>
<colgroup>
<col width="290">
</colgroup>
<thead>
<tr>
<th align="left" width="290">Application</th>
<th align="left">Description</th>
</tr>
</thead>
<tbody>
<tr>
<td><nobr>🧑‍🎨 <strong><code>vector-editor</code></strong></nobr><br><nobr><a href="apps/vector-editor">README</a></nobr></td>
<td>Vector editor for creating and editing vector features exported as GeoJSON.</td>
</tr>
<tr>
<td><nobr>💡 <strong><code>demos</code></strong></nobr><br><nobr><a href="apps/demos">README</a></nobr></td>
<td>Developer demos — UI demos, icon catalog, and runtime icons, built from <code>main</code>: <a href="https://preview.open-mapsight.org">developer demos</a>. Curated examples: <a href="https://showcase.open-mapsight.org">Mapsight showcase</a>.</td>
</tr>
</tbody>
</table>

## Starters

Copy-out host integration templates. See [`starters/README.md`](starters/README.md).

<table>
<colgroup>
<col width="290">
</colgroup>
<thead>
<tr>
<th align="left" width="290">Starter</th>
<th align="left">Status</th>
<th align="left">Description</th>
</tr>
</thead>
<tbody>
<tr>
<td><nobr><strong><code>mapsight-host-starter</code></strong></nobr><br><nobr><a href="starters/mapsight-host-starter/README.md">README</a></nobr></td>
<td><strong>Beta</strong></td>
<td>Host embed build (<code>browserEmbed</code> + paste-ready snippet).</td>
</tr>
<tr>
<td><nobr><strong><code>mapsight-next-starter</code></strong></nobr><br><nobr><a href="starters/mapsight-next-starter/README.md">README</a></nobr></td>
<td><strong>WIP</strong></td>
<td>Next.js App Router copy-out template.</td>
</tr>
<tr>
<td><nobr><strong><code>mapsight-vite-spa-starter</code></strong></nobr><br><nobr><a href="starters/mapsight-vite-spa-starter/README.md">README</a></nobr></td>
<td><strong>WIP</strong></td>
<td>Minimal Vite + React Router SPA copy-out template.</td>
</tr>
</tbody>
</table>

## Documentation

See **[`docs/README.md`](docs/README.md)** — role-based paths, architecture, integration guides, and getting started.

## Development

```bash
# Install with pnpm
pnpm install

# Run all tests & checks
pnpm test
pnpm lint
pnpm typecheck
pnpm format:check

# Watch mode
pnpm watch

# Build everything
pnpm build

# Build single package
pnpm --filter @mapsight/vector-style-compiler build
```

## License

The public framework is **[MIT](LICENSE)**. See [`docs/LICENSING.md`](docs/LICENSING.md) and
[`docs/TRADEMARK.md`](docs/TRADEMARK.md) for code and brand terms.

For licensing or trademark questions, contact
[contact@open-mapsight.org](mailto:contact@open-mapsight.org). For code, docs, and integration questions, use
[GitHub issues](https://github.com/open-mapsight/mapsight/issues).

## Community

Participation in Mapsight community spaces is governed by our
[Code of Conduct](CODE_OF_CONDUCT.md) (Contributor Covenant 3.0).

## Security

To report a security vulnerability, see the
[Mapsight security policy](https://github.com/open-mapsight/.github/blob/main/SECURITY.md)
or email [security@open-mapsight.org](mailto:security@open-mapsight.org).
