# @mapsight/ui

![Mapsight UI (@mapsight/ui): Composable React UI. Work in progress; used in controlled production deployments, not yet turnkey.](https://raw.githubusercontent.com/open-mapsight/mapsight/main/docs/assets/brand/ui-npm-header-en.png)

Default **React UI** for [Mapsight](https://github.com/open-mapsight/mapsight) — maps, feature lists, filters, layer
switchers, and embed helpers on top of [
`@mapsight/core`](https://github.com/open-mapsight/mapsight/blob/main/packages/core/README.md). Pass a compiled vector
`styleFunction` (typically from [
`@mapsight/traffic-style`](https://github.com/open-mapsight/mapsight/blob/main/packages/traffic-style/README.md) or your
own [
`@mapsight/vector-style-compiler`](https://github.com/open-mapsight/mapsight/blob/main/packages/vector-style-compiler/README.md)
build) and a declarative config object, and `browserEmbed()` mounts the Redux-backed GIS runtime into a DOM container.

See the [documentation hub](https://github.com/open-mapsight/mapsight/blob/main/docs/README.md) for architecture,
integration patterns, and licensing.

## Quick start

```ts
import styleFunction from "@mapsight/traffic-style/default";
import browserEmbed from "@mapsight/ui/embed/browser";
import createDefaultPlugins from "@mapsight/ui/plugins/browser-defaults";

// Declarative layer/view/list config — builders in @mapsight/ui/config
import baseMapsightConfig from "./mapsight-config";

browserEmbed(document.getElementById("map")!, {
	styleFunction,
	baseMapsightConfig,
	createOptions: {
		plugins: createDefaultPlugins(),
		uiState: {map: {show: true}, list: {show: true}},
	},
});
```

[Getting started](https://github.com/open-mapsight/mapsight/blob/main/docs/getting-started.md) has a complete example
with config, styles and data. In a React app, use `Instance` as shown [below](#custom-react-controls).

For a larger config, see [
`apps/demos/src/ui-demos/full-config.tsx`](https://github.com/open-mapsight/mapsight/blob/main/apps/demos/src/ui-demos/full-config.tsx).

Runnable apps: [`apps/demos`](https://github.com/open-mapsight/mapsight/tree/main/apps/demos) (full UI demo) and [
`starters/mapsight-host-starter`](https://github.com/open-mapsight/mapsight/tree/main/starters/mapsight-host-starter) (
host embed), [
`starters/mapsight-next-starter`](https://github.com/open-mapsight/mapsight/tree/main/starters/mapsight-next-starter) (
Next.js host).

## Custom React controls

Place controls inside the same `Instance` as the map. `MapFrame` provides the map
target, keyboard access and credits for visible layers. Give the frame a height.
Its children can use absolute positioning for overlays. Use `createMapPlugins()`
for a map whose host owns the page title, URL, storage and scrolling.

```tsx
import {useState} from "react";

import Instance from "@mapsight/ui/components/instance";
import MapFrame from "@mapsight/ui/components/map-frame";
import useMapActions from "@mapsight/ui/hooks/useMapActions";
import createMapPlugins from "@mapsight/ui/plugins/map-defaults";

import {config, layers, styleFunction} from "./map-config";

function OpacityControl() {
	const {setLayerOption} = useMapActions<keyof typeof layers>();
	return (
		<input
			aria-label="Canal opacity"
			type="range"
			min={0}
			max={1}
			step={0.05}
			defaultValue={1}
			onChange={(event) =>
				setLayerOption("canal", "opacity", event.target.valueAsNumber)
			}
			style={{position: "absolute", top: 12, left: 12}}
		/>
	);
}

export default function CanalMap() {
	const [options] = useState(() => ({
		lang: "en",
		plugins: createMapPlugins(),
	}));
	return (
		<Instance
			baseMapsightConfig={config}
			createOptions={options}
			styleFunction={styleFunction}
		>
			<MapFrame mapTitle="Canal plan" style={{height: 400}}>
				<OpacityControl />
			</MapFrame>
		</Instance>
	);
}
```

Here `layers` is the object passed to the `map(layers, view)` config builder.
The generic checks layer names against its keys. The option name determines
the value type. The callbacks target the default map unless you pass a custom
controller name to the hook.

Import each hook as the default export of `@mapsight/ui/hooks/<name>`.

| Hook                                                    | Use it to                                                                                                                                                                     |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `useMapActions()`                                       | Animate a view, fit a layer, rotate the map, or update a layer’s style, opacity, visibility, stacking order or WebGL options.                                                 |
| `useMapSelector(viewExtentSelector)`                    | Read a map selector without indexing the Redux store. The value is undefined until the map state exists.                                                                      |
| `useFeatureSelection()`                                 | Read `selectedId`, call `select(id)` to replace the selection, or `clear()` to remove it.                                                                                     |
| `useFeatureSourceActions<{reserved: boolean}>("desks")` | Call `updateFeatureProperty("A1", "reserved", true)`, update several features with `updateFeatures`, or replace the collection with `setData`. Edits stay in the local store. |
| `useMapInteraction("MouseWheelZoom")`                   | Bind `[active, setActive]` to a checkbox for a configured interaction.                                                                                                        |
| `useMapController()`                                    | Access the map controller for imperative operations. Plugins can import `{getMapController}` from the same module and pass their store.                                       |

## Package layout

| Import                                              | Role                                                                           |
| --------------------------------------------------- | ------------------------------------------------------------------------------ |
| `@mapsight/ui`                                      | `create()`: store and `render()` for your own renderer                         |
| `@mapsight/ui/components/*`, `plugins/*`, `hooks/*` | React components, plugins, hooks                                               |
| `@mapsight/ui/config`                               | Config builders (`map`, `features`, `featureList`)                             |
| `@mapsight/ui/config/schema/index`                  | Zod schemas of the config                                                      |
| `@mapsight/ui/headings`                             | Contextual native headings and scopes for host-composed UI                     |
| `@mapsight/ui/async-status`                         | Loading / error / empty view model + adapters (no Query peer)                  |
| `@mapsight/ui/async-status/components`              | `AsyncStatusRegion`, `AsyncStatusIndicator`                                    |
| `@mapsight/ui/react-query`                          | TanStack Query adapters (`QueryStatusRegion`) — optional peer                  |
| `@mapsight/ui/embed/browser`                        | CMS embed bootstrap (`browserEmbed`, hydration from `data-dehydrated-state`)   |
| `@mapsight/ui/embed/node`                           | SSR entry (`nodeEmbed`): HTML shell + `emitFragment` / `data-dehydrated-state` |
| `@mapsight/ui/components/tooltip`                   | Hover/focus tooltip for host controls (accessible name stays on the control)   |

Peer dependency: `react`, `react-dom`. Optional peer for Query helpers: `@tanstack/react-query`.

Loading/error presentation architecture:
[docs/ASYNC_STATUS.md](https://github.com/open-mapsight/mapsight/blob/main/packages/ui/docs/ASYNC_STATUS.md).

## Location button

Import `UserGeoLocationButton` as the default export of `@mapsight/ui/components/map-overlay/user-geo-location-button`.
By default, the button centers the map once its request succeeds. Pass `positionOptions` to configure the browser's
`getCurrentPosition` call (for example, `positionOptions={{timeout: 5000}}`). Supply `onLocate` to handle
`{longitude, latitude}` in WGS84 degrees instead of centering. Only successful button requests call `onLocate`.
If the browser has not responded after 10 seconds, the button accepts a retry. A retry supersedes the earlier
request. Without a retry, a slow result still counts.

## Tag filter

`uiState.tagSwitcher` filters a feature source by the `tagGroups` of its features. It shows one row per tag. Set
`display: "chips"` to show chips instead:

```ts
tagSwitcher: {
	show: true,
	featureSourceId: "places",
	display: "chips",
	tagIcons: {Museum: "museum", "Step-free": "fa-wheelchair"},
},
```

- Each chip shows how many features are left if its tag is chosen too. Chips without features cannot be chosen. The
  numbers follow the tag filter, not the list's search or other filters.
- Chips are sorted by the number of features in the source, so `sortTags` has no effect. A group with more than ten
  tags starts with the first eight and a button for the rest.
- `tagIcons` is optional. An id without colours is drawn in the text colour. An id with colours, such as
  `museum/#be123c`, looks like on the map. Import the pictogram pack that an id belongs to.

For your own controls, `useMatchingTagCounts` from `@mapsight/ui/hooks/useMatchingTagCounts` returns the same numbers as
`{[group]: {count, tags: {[tag]: number}}}`. Tags without features are missing.
`<MapsightIcon id="museum" inheritColor />` draws a pictogram in the text colour.

## Heading hierarchy

For headings that fit the host page, set `future.v8_automaticHeadings: true` and `headings.baseLevel` on create
options (`2` beneath the host's `h1`). Without the flag, existing 7.x heading elements remain. See
[Heading hierarchy](https://github.com/open-mapsight/mapsight/blob/main/packages/ui/docs/HEADINGS.md) for composed
hosts, explicit overrides, list grouping, and SSR configuration.

## Hydration

The browser embed renderer and `<Instance>` run `afterRender` plugins after React commits. Asynchronous host renderers
call `props.deferCommit()` before scheduling React and pass the returned callback to `AppContext.onCommit`. Spread
`props.serverState` into `AppContext` to pin React-Redux's hydration snapshot. Synchronous custom renderers retain
completion on return. See [SSR and hydration](https://github.com/open-mapsight/mapsight/blob/main/docs/integration/SSR_HYDRATION.md#renderer-commit-lifecycle)
for the contract and migration example.

Server embeds can opt into `compactFeatureSourceIndexes: true` on `nodeEmbed` to
omit derived lookup indexes from wire JSON. Core restores the indexes before
hydration. See [Compact SSR state](https://github.com/open-mapsight/mapsight/blob/main/packages/ui/docs/COMPACT_SSR.md)
for the API and compatibility requirements.

A server render only loads feature details (`detailsUrl`) from the origin of `createOptions.baseUrl` and from
`createOptions.detailsUrlOrigins`. The browser loads the others. See
[What a server render loads](https://github.com/open-mapsight/mapsight/blob/main/docs/integration/SSR_HYDRATION.md#what-a-server-render-loads).

## SCSS (host builds)

The npm package includes `src/scss/` (variables, reset, default theme partials). Host apps compile their own stylesheet
with Sass. Point `$ms3-iconPath` at `@mapsight/ui/dist/img/` so your bundler resolves UI chrome icons (`mapsight-ui/*`)
as assets (Vite/Webpack `~` alias — see starters and [
`apps/demos`](https://github.com/open-mapsight/mapsight/tree/main/apps/demos)):

```scss
@use "@mapsight/ui/src/scss/variables" with (
	$ms3-iconPath: "~@mapsight/ui/dist/img/"
);
@use "@mapsight/ui/src/scss/default";
@use "@mapsight/ui/src/scss/themes/2022-03" as theme;
```

### Light and dark themes

Load the optional palette after the default styles with
`@use "@mapsight/ui/src/scss/themes/day-night";`. Set `data-ms-theme="light"`
or `data-ms-theme="dark"` on a parent of the interface. With the default
root token scope, two maps can use different themes on the same page. Changing
the attribute preserves the current view and selection. Basemap tiles and
feature colors keep their own styles.

### CSS design tokens (`--ms3-*`)

`default` loads `src/scss/_tokens.scss`, which mirrors configured Sass variables as CSS custom
properties (colors, type sizes, radii, z-indexes, scrollbar tokens, and similar). Prefer
`var(--ms3-…)` for new CSS-only styles and easy property values in UI SCSS. Compile-time options
(`$ms3-option-*`), breakpoints, and icon path concatenation stay as Sass for now.

**Where tokens are emitted** is controlled by `$ms3-tokens-selector` (configured with the other
variables):

| Value               | Behavior                                                                             |
| ------------------- | ------------------------------------------------------------------------------------ |
| `":root"` (default) | Document-wide defaults. Use when host chrome or portals live outside `.ms3-wrapper`. |
| `".ms3-wrapper"`    | Tokens only on each Mapsight root — better when several instances share a page.      |
| `null`              | No automatic emission; call the mixin yourself (see below).                          |

```scss
@use "@mapsight/ui/src/scss/variables" with (
	$ms3-iconPath: "~@mapsight/ui/dist/img/",
	$ms3-tokens-selector: ".ms3-wrapper"
);
@use "@mapsight/ui/src/scss/default";
```

**Mixin for custom scopes / multiple themes.** The compiled Sass config is still one set of values
per stylesheet, but you can attach that set (or pure CSS overrides) to different selectors:

```scss
@use "@mapsight/ui/src/scss/variables" with (
	$ms3-tokens-selector: null // disable auto-emit from default/tokens
);
@use "@mapsight/ui/src/scss/default";
@use "@mapsight/ui/src/scss/tokens" as msTokens;

.ms3-wrapper {
	@include msTokens.tokens;
}

// Further themes: override tokens on a modifier (inherits from the wrapper include above)
.ms3-wrapper.ms3-wrapper--dark {
	--ms3-primary-color: #f5f5f5;
	--ms3-background-color: #111;
	--ms3-border-color: #333;
}
```

You can also keep auto-emit on `.ms3-wrapper` and only add modifier overrides — no need for `null`
unless you want a selector that is not `$ms3-tokens-selector`.

Some surfaces ignore the colour tokens until you set `$ms3-future-v8-themedSurfaces: true`; see
[Themed surfaces and dark host themes](#themed-surfaces-and-dark-host-themes-ms3-future-v8-themedsurfaces).

### Themed chrome icons (`$ms3-future-v8-themedIcons`)

By default the UI chrome icons (`mapsight-ui/*.svg`: map controls, list filter buttons, layer switcher checkboxes,
search, close buttons, feature links, place actions, loading/error status) are CSS background images, so they keep the
colours baked into the SVG files (theme blue `#0e78ad`, red `#cc100c`) whatever the `--ms3-*` tokens say. Opt in to
paint them in the theme colours instead:

```scss
@use "@mapsight/ui/src/scss/variables" with (
	$ms3-iconPath: "~@mapsight/ui/dist/img/",
	$ms3-future-v8-themedIcons: true
);
@use "@mapsight/ui/src/scss/default";
```

The SVG then only provides the shape (CSS `mask-image`); the colour comes from these properties, resolved on each
icon so that overrides on `.ms3-wrapper` or any ancestor apply:

| Icons                                                  | Colour                                                   |
| ------------------------------------------------------ | -------------------------------------------------------- |
| Controls and statuses (was blue)                       | `var(--ms3-icon-color, var(--ms3-theme-color-a))`        |
| Hover and active states: sort, filter, reset (was red) | `var(--ms3-icon-color-active, var(--ms3-theme-color-b))` |
| Error status (was red)                                 | `var(--ms3-icon-color-error, var(--ms3-theme-color-b))`  |
| Inactive or unavailable geolocation (was grey)         | `var(--ms3-icon-color-muted, #a8a8a8)`                   |

```css
.ms3-wrapper {
	--ms3-theme-color-a: #1e5631; /* recolours buttons, links and icons */
	--ms3-icon-color-muted: #6b6b6b; /* optional: icons only */
}
```

`--ms3-icon-color*` are optional overrides and are not emitted by `tokens`. In the default theme the result matches the
background icons except for two colour corrections: the red icons use `--ms3-theme-color-b` (`#cc0000` instead of
`#cc100c`), and the feature-details print icon uses the theme blue (`#0e78ad` instead of `#207ab6`). The Mapsight
watermark (`.ms3-logo`) stays as it is.

**Compatibility.** Without the flag, the compiled CSS is unchanged. With the flag:

- Icon files from your own `$ms3-iconPath` still work, but only their shape is used. Multi-colour icons become
  single-colour. Keep the flag off if you rely on coloured icon files.
- Icons must load from the page's origin, as `data:` URIs (Vite inlines small assets by default), or with an
  `Access-Control-Allow-Origin` header: browsers fetch mask images in CORS mode and drop a cross-origin icon without it.
- Host CSS that replaces an icon with `background-image` must set `mask-image` (and `-webkit-mask-image`) instead.
  Map control and status icons stay on `::before`, place-action icons on their `__icon` span. Controls with their own border, hover background or focus ring (list filter
  buttons, feature links, dialog close, search buttons) now draw the icon on a `::before` box covering the control
  (`::after` for the layer switcher checkbox and the search reset icon), so `background-image` on the control itself
  no longer shows the icon.
- A mask makes its box stack like a positioned element. Host panels that should cover Mapsight controls need
  `position` and `z-index: 1` or more; the layer switcher and tool overlays already set this.
- In forced-colors (high contrast) mode the icons use system colours (`ButtonText`, `CanvasText`, `LinkText`,
  `GrayText`; `Highlight` for active states) instead of the theme colours. Browsers print icons like other
  backgrounds: only when the user enables background graphics.

In v8 this becomes the only behaviour and the flag is removed (see
[Decision 012](https://github.com/open-mapsight/mapsight/blob/main/docs/architecture/decisions/012-future-flags-for-next-major-ui.md)).

### Themed surfaces and dark host themes (`$ms3-future-v8-themedSurfaces`)

By default a few surfaces keep fixed light colours whatever the `--ms3-*` tokens say: the `.ms3-wrapper` background
(white), the attribution box, the tool overlay, the mini legend, the link share field and button, the list search input,
and the map controls on narrow screens (`rgba(255, 255, 255, 0.9)`). A host with a dark theme, for example one
following `prefers-color-scheme: dark`, then gets light boxes with light text in them. Opt in to take these colours from
the tokens:

```scss
@use "@mapsight/ui/src/scss/variables" with (
	$ms3-iconPath: "~@mapsight/ui/dist/img/",
	$ms3-future-v8-themedSurfaces: true,
	$ms3-future-v8-themedIcons: true // recommended with dark themes, see above
);
@use "@mapsight/ui/src/scss/default";
```

| Surface or text                                        | Before                     | With the flag                                                                          |
| ------------------------------------------------------ | -------------------------- | -------------------------------------------------------------------------------------- |
| `.ms3-wrapper` (also map-only and fullscreen)          | `white`                    | `var(--ms3-page-background-color)`                                                     |
| Attribution backing and text                           | `#fff`, `#222`             | `var(--ms3-background-color)`, `var(--ms3-primary-color)`                              |
| Tool overlay, mini legend, link share button           | `white`                    | `var(--ms3-background-color)`                                                          |
| Link share field                                       | `#444` on `#f5f5f5`        | `var(--ms3-primary-color)` on `var(--ms3-background-color-offset)`                     |
| Link share icon (inline SVG)                           | `#000`                     | `var(--ms3-foreground-color)`                                                          |
| List search input                                      | `#222` on `#fff`, `#ccc`   | `var(--ms3-primary-color)` on `var(--ms3-background-color)`, `var(--ms3-border-color)` |
| Map controls on narrow screens                         | `rgba(255, 255, 255, 0.9)` | `var(--ms3-map-control-background-color)`, see below                                   |
| Search reset circle                                    | `#eee`                     | `var(--ms3-background-color-offset)`                                                   |
| Disabled page in list pagination                       | `#555`                     | `var(--ms3-secondary-color)`                                                           |
| Marked point coordinates                               | `#5c5c5c`                  | `var(--ms3-marked-point-coords-fg, var(--ms3-secondary-color))`                        |
| Map point menu border                                  | `rgb(0 0 0 / 10%)`         | `--ms3-foreground-color` at 10 % opacity                                               |
| Text in buttons, inputs and selects without own colour | browser default            | inherited, like other text in the wrapper                                              |

Two optional properties, not emitted by `tokens`:

- `--ms3-map-control-background-color`: background of the map controls on narrow screens. Default:
  `--ms3-background-color` at 90 % opacity.
- `--ms3-color-scheme`: `color-scheme` of `.ms3-wrapper`. Unset, the wrapper inherits the page's `color-scheme`, so
  checkboxes, select menus and scrollbars follow the host. Set it (for example to `dark`) when only the Mapsight
  tokens are dark and the page itself is not.

In the default theme the result matches today's colours, except that four near-duplicate greys now come from the
tokens: the link share field (`#444` on `#f5f5f5` becomes `#222` on `#f2f2f2`), the disabled page number and the marked
point coordinates (`#555` and `#5c5c5c` become `#636567`), and the search reset circle (`#eee` becomes `#f2f2f2`).

Text that Mapsight does not colour itself inherits the host's text colour, as before. A dark theme therefore sets the
colour tokens **and** a light text colour on the page, or on the wrapper and portaled surfaces. Modals and the list
options popover render under `document.body`, outside `.ms3-wrapper`, so a wrapper-only text colour does not reach
them. Place actions and outbound links also need their own foreground tokens: the emitted defaults are fixed Sass
colours, so changing `--ms3-foreground-color` alone does not update them. Load the theme after the Mapsight CSS,
because `tokens` emits the defaults on the same `:root` selector:

```css
@media (prefers-color-scheme: dark) {
	:root {
		color-scheme: dark;
		--ms3-primary-color: #e8ecf1;
		--ms3-inverted-primary-color: #111418;
		--ms3-secondary-color: #aeb6c0;
		--ms3-tertiary-color: #aeb6c0;
		--ms3-theme-color-a: #7cc0ff;
		--ms3-theme-color-b: #ff9b8a;
		--ms3-background-color: #1a1e23;
		--ms3-background-color-offset: #242a31;
		--ms3-background-color-offset-2: #2e353e;
		--ms3-page-background-color: #111418;
		--ms3-background-highlight-color: #2b323a;
		--ms3-foreground-color: #f3f5f8;
		--ms3-place-actions-fg: var(--ms3-foreground-color);
		--ms3-outbound-fg: var(--ms3-foreground-color);
		--ms3-border-color: #6b7682;
		--ms3-table-line-color: #3c444e;
		--ms3-tooltip-background-color: #242a31;
		--ms3-tooltip-border-color: #aeb6c0;
		--ms3-attributions-background-color: rgb(26 30 35 / 85%);
		--ms3-focus-ring-color: #3b82f6;
		--ms3-scrollbar-track-color: #1a1e23;
		--ms3-scrollbar-thumb: rgb(220 228 236 / 30%);
		--ms3-scrollbar-thumb-hover: rgb(220 228 236 / 50%);
	}

	.ms3-wrapper,
	.ms3-modal__inner,
	.ms3-list-options__popover {
		color: var(--ms3-primary-color);
	}
}
```

With this sample every text pair stays at 4.5:1 or more, and icons, focus rings and field borders at 3:1 or more. Set
`--ms3-attributions-background-color` too, because the default is translucent white. Also set `--ms3-focus-ring-color`:
it draws the map's focus ring on the (still light) tiles and the focus ring of the point input buttons on dark panels,
so it needs a mid-tone with 3:1 against both. The default `#005fcc` has only 2.8:1 on `#1a1e23`; `#3b82f6` has 3.2:1 on
light tiles (`#f2efe9`) and 4.6:1 on `#1a1e23`.

**Compatibility.** Without the flag, the compiled CSS is unchanged. With the flag:

- Hosts that already set `--ms3-background-color` or `--ms3-page-background-color` to something other than white now
  see that colour on the wrapper and the surfaces above.
- Buttons, inputs and selects that Mapsight does not colour inherit the text colour instead of the browser's
  `buttontext`/`fieldtext`. The rule has no specificity, so any host rule wins. `reset` already did this.
- Not covered: map tiles and feature styles (`@mapsight/traffic-style`), the white halos around the map focus ring
  and keyboard crosshair (they sit on tiles), drop shadows, the deprecated hint.css tooltips, and OpenLayers' own
  controls (theme those with the `--ol-*` properties).

In v8 this becomes the only behaviour and the flag is removed (see
[Decision 012](https://github.com/open-mapsight/mapsight/blob/main/docs/architecture/decisions/012-future-flags-for-next-major-ui.md)).

### Shared surfaces and buttons (`$ms3-future-v8-unifiedSurfaces`)

Tool overlays, dialogs, popovers, panels, menus and tooltips share one set of primitives, so a host restyles all of
them through a few tokens instead of overriding each component. Always available, with no change to existing
components:

- `.ms3-surface` with `__header`, `__title`, `__close`, `__body`, `__footer` and `__menu-item`, plus
  `.ms3-surface--tooltip`, `.ms3-surface--modal` (dims the `::backdrop` of a native modal `<dialog>`) and
  `.ms3-surface-backdrop`, for host markup and custom components (`blocks/surface`).
- `.ms3-button--primary`, `--secondary`, `--quiet`, `--icon` and `--close` (`blocks/button`). A bare `.ms3-button` stays
  unstyled.
- The `Button` component, which renders these classes. `type` defaults to `"button"`, so it never submits a host form.
  `label` adds visually hidden text for icon-only buttons; `close` defaults it to the translated "close".
- The Sass mixins behind them, `mixins/surface` and `mixins/button`, for host components.

```tsx
import Button from "@mapsight/ui/components/button";

<div className="ms3-surface">
	<header className="ms3-surface__header">
		<h2 className="ms3-surface__title">Export</h2>
		<Button
			variant="close"
			className="ms3-surface__close"
			onClick={close}
		/>
	</header>
	<div className="ms3-surface__body">…</div>
	<footer className="ms3-surface__footer">
		<Button variant="primary">Download</Button>
		<Button onClick={close}>Cancel</Button>
	</footer>
</div>;
```

Tokens. `tokens` emits the first four; the rest are optional overrides whose fallbacks resolve on each element, so an
override on `:root`, `.ms3-wrapper` or any other ancestor applies:

| Token                                   | Default                                                            |
| --------------------------------------- | ------------------------------------------------------------------ |
| `--ms3-focus-ring-color`                | `#005fcc` (`$ms3-focusRingColor`)                                  |
| `--ms3-focus-ring-width`                | `3px` (`$ms3-focusRingWidth`)                                      |
| `--ms3-focus-ring-offset`               | `2px` (`$ms3-focusRingOffset`); inset rings use minus the width    |
| `--ms3-surface-shadow`                  | `5px 5px 10px rgba(0, 0, 0, 0.5)` (`$ms3-surfaceShadow`)           |
| `--ms3-surface-radius`                  | `var(--ms3-border-radius)`                                         |
| `--ms3-surface-border`                  | `1px solid var(--ms3-border-color)`                                |
| `--ms3-button-primary-background`       | `var(--ms3-theme-color-a)`                                         |
| `--ms3-button-primary-background-hover` | the primary background mixed 20 % towards `--ms3-foreground-color` |
| `--ms3-button-primary-color`            | `var(--ms3-inverted-primary-color)`                                |
| `--ms3-control-border-color`            | `--ms3-foreground-color` mixed 54 % into `--ms3-background-color`  |
| `--ms3-menu-item-background-hover`      | `var(--ms3-background-highlight-color)`                            |
| `--ms3-menu-item-color-hover`           | the inherited text colour                                          |
| `--ms3-tooltip-color`                   | `var(--ms3-primary-color)`                                         |
| `--ms3-tooltip-shadow`                  | `10px 10px 20px -3px rgba(0, 0, 0, 0.33)`                          |
| `--ms3-background-color-app-overlay`    | already emitted; now also the backdrop of modal surfaces           |

Accessibility (WCAG 2.1 AA) is built in, and the defaults are checked by tests on the compiled CSS, for the default
tokens and the dark sample above:

- Text 4.5:1 or more; button boundaries, field borders, icons and the focus ring 3:1 or more, also on hover.
  `--ms3-control-border-color` is derived from the text and background colours for that reason; a fixed grey such as
  `#767676` falls below 3:1 on dark hover backgrounds. When you override it, keep 3:1 against
  `--ms3-background-color` and `--ms3-background-highlight-color`.
- Buttons and menu rows from the primitives are at least 36 × 36 px (WCAG 2.2 asks for 24).
- The `:focus-visible` ring is never clipped: close buttons, menu rows and other elements flush with the edge of a
  scrolling or clipping container draw it inside (`outline-offset` minus the width).
- The close × is a mask filled with the text colour (`currentColor`), so it follows themes, hover and forced colours
  (`ButtonText`). It needs no request.

**The flag.** With `$ms3-future-v8-unifiedSurfaces: true` the existing components take their look from these
primitives:

```scss
@use "@mapsight/ui/src/scss/variables" with (
	$ms3-iconPath: "~@mapsight/ui/dist/img/",
	$ms3-future-v8-unifiedSurfaces: true
);
@use "@mapsight/ui/src/scss/default";
```

| Component                                                                                                                                                    | With the flag                                                                                                  |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| Tool overlay (measure, share location), modal, native and popover dialog, layer switcher, search results, filter panel, list options popover, map point menu | surface: border, radius and shadow from the tokens; header, title, body and footer from the primitives         |
| `.ms3-dialog-close-button` (`CloseOverlayButton`), feature selection info close button                                                                       | 36 × 36 × in the text colour, inset ring, instead of the blue 42 × 34 tab with `reset.svg` and the drawn lines |
| `.ms3-map-tool-action` / `--secondary`, link share button, list options reset, place actions copy, point input buttons                                       | secondary / quiet / icon / primary buttons                                                                     |
| Map point menu rows, navigate menu of the place actions                                                                                                      | menu rows with an inset ring                                                                                   |
| Tooltips, control tooltips                                                                                                                                   | tooltip surface                                                                                                |
| Focus rings of the other UI controls                                                                                                                         | `--ms3-focus-ring-*` instead of each component's own outline                                                   |

The class names and markup stay the same, so host overrides keep matching, but host rules that restyled these
components one by one become unnecessary and may now fight the primitives. Without the flag the compiled CSS keeps
today's look. Three keyboard focus fixes apply either way: `.ms3-dialog-close-button` gets a 3 px ring drawn inside
(before, the browser default, cut off where the button touches the edge of a clipping container), the feature
selection info close button gets a visible ring, and a focused `aria-disabled` tool action fades its colours instead
of its opacity, which faded the ring below 3:1. The focus rings that already used `#005fcc` read the `--ms3-focus-ring-*` tokens, with the same
defaults.

In v8 this becomes the only behaviour, internal buttons render `Button`, and the flag is removed (see
[Decision 012](https://github.com/open-mapsight/mapsight/blob/main/docs/architecture/decisions/012-future-flags-for-next-major-ui.md)).

Scroll utilities (also from `default`): `.ms3-minimal-scrollbar`, `.ms3-scroll-container`, plus mixins under
`src/scss/mixins/minimal-scrollbar`.

Copy `@mapsight/traffic-style` icons (`mapsight-icons*`) to `public/img/` separately — they are fetched at runtime via
`imagesUrl`, not via this SCSS path.

When contributing UI SCSS, keep base partials such as `src/scss/blocks/*` minimal and structural. Opinionated visual
treatment — fixed dimensions, dense spacing, expanded panel widths, grid breakpoints, and host-specific sizing — belongs
in an explicit theme under `src/scss/themes/` or in the host app's own stylesheet.

Copy-out templates: [
`starters/mapsight-host-starter`](https://github.com/open-mapsight/mapsight/tree/main/starters/mapsight-host-starter), [
`starters/mapsight-next-starter`](https://github.com/open-mapsight/mapsight/tree/main/starters/mapsight-next-starter), [
`starters/mapsight-vite-spa-starter`](https://github.com/open-mapsight/mapsight/tree/main/starters/mapsight-vite-spa-starter).

## Safe areas and viewport controls

For an edge-to-edge page, add `viewport-fit=cover` to the viewport meta tag and
put `ms3-safe-area` on an ancestor of the instance. The default stylesheet reads
`--ms3-safe-area-inset-top`, `-right`, `-bottom` and `-left` from the corresponding
CSS environment variables. Override them on that ancestor to simulate a device.
Fullscreen and map-only wrappers reserve the safe rectangle once. Inline maps
inset the overlay (including attribution) and sheet content instead.

Import `ViewportBar` and `SuggestedLayerPill` from
`@mapsight/ui/components/viewport-bar`. Mount the bar inside `AppWrapper`, for example
by returning it from the `components.AppWrapperStart` override. Fullscreen and
map-only views disable interaction outside the wrapper. Keep the bar clear of
other fixed controls and use `--ms3-fullscreen-top` for header clearance.
The bar wraps in tab order and scrolls vertically when space runs out.

```tsx
<ViewportBar label="Suggested layers">
	<SuggestedLayerPill
		label="Shapes"
		pressed={rings === lines ? rings : "mixed"}
		onPressedChange={(visible) => {
			setRings(visible);
			setLines(visible);
		}}
	/>
</ViewportBar>
```

Activating a mixed group selects all its layers. Activating a selected group
clears them. Override `--ms3-viewport-bar-background`, `--ms3-viewport-bar-color`,
`--ms3-pill-active-background` and `--ms3-pill-active-color` to theme the controls.

## Attribution mark

The map overlay shows an optional **Erstellt mit Mapsight** / **Built with Mapsight** mark (`.ms3-logo`). It is a link
to `https://open-mapsight.org/` whose accessible name is the visible text (`ui.map-overlay.logo.copyright`). German and
English follow the UI language; other languages use the German mark. Desktop views show 120×40 CSS px, mobile and
map-only views 90×30. The SVGs ship in `dist/img/mapsight-ui/` and load through `$ms3-iconPath` like the other UI
icons, without external requests.

Hosts may disable or replace it:

- CSS: `.ms3-logo { display: none; }`, or your own `background` on `.ms3-logo` (keeps the link and its name).
- Create option `components: {MapOverlayLogo: () => null}`, or your own component instead of `() => null`.
- The `MapOverlayBottomLeft` and `MapOverlayModal` component slots still replace the areas that contain it.

When shown, use the artwork unmodified (no opacity, filters or cropping). See the
[trademark policy](https://github.com/open-mapsight/mapsight/blob/main/docs/TRADEMARK.md#logos-and-visual-identity).

## Documentation

| Guide                                                                                                                          | Package                   | Description                                           |
| ------------------------------------------------------------------------------------------------------------------------------ | ------------------------- | ----------------------------------------------------- |
| [Documentation hub](https://github.com/open-mapsight/mapsight/blob/main/docs/README.md)                                        | —                         | Architecture, ecosystem, integration overview         |
| [Mapsight Redux Architecture](https://github.com/open-mapsight/mapsight/blob/main/packages/core/docs/REDUX_ARCHITECTURE.md)    | `@mapsight/core`          | GIS state layer — store, controllers, OpenLayers sync |
| [Mapsight Action API — Decision Guide](https://github.com/open-mapsight/mapsight/blob/main/packages/core/docs/ACTION_GUIDE.md) | `@mapsight/core`          | Which action API to dispatch for a given task         |
| [View permalink plugin](https://github.com/open-mapsight/mapsight/blob/main/packages/ui/docs/VIEW_PERMALINK.md)                | `@mapsight/ui`            | Map view, layers and filters in the page address      |
| [SSR and hydration](https://github.com/open-mapsight/mapsight/blob/main/docs/integration/SSR_HYDRATION.md)                     | —                         | CMS embed + `data-dehydrated-state` contract          |
| [CMS PHP integration](https://github.com/open-mapsight/mapsight/blob/main/docs/integration/CMS_PHP.md)                         | —                         | Classic PHP host pattern                              |
| [React SPA](https://github.com/open-mapsight/mapsight/blob/main/docs/integration/REACT_SPA.md)                                 | —                         | Standalone React apps                                 |
| [Next.js](https://github.com/open-mapsight/mapsight/blob/main/docs/integration/NEXTJS.md)                                      | —                         | Next.js host notes                                    |
| [Bring your own interface](https://github.com/open-mapsight/mapsight/blob/main/docs/integration/CUSTOM_INTERFACE.md)           | —                         | `Instance` and `Map` with your own interface          |
| [Default icons and vector styles](https://github.com/open-mapsight/mapsight/blob/main/packages/traffic-style/README.md)        | `@mapsight/traffic-style` | Precompiled style function and icon catalog           |

## Related packages

| Package                                                                                                                           | Role                                                |
| --------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| [`@mapsight/core`](https://github.com/open-mapsight/mapsight/blob/main/packages/core/README.md)                                   | Redux GIS runtime (usable without React)            |
| [`@mapsight/traffic-style`](https://github.com/open-mapsight/mapsight/blob/main/packages/traffic-style/README.md)                 | Default style function and icons                    |
| [`@mapsight/vector-style-compiler`](https://github.com/open-mapsight/mapsight/blob/main/packages/vector-style-compiler/README.md) | CSS subset → compiled style function                |
| [`@mapsight/lib-ol`](https://github.com/open-mapsight/mapsight/blob/main/packages/lib-ol/README.md)                               | OpenLayers helpers (style cache, map fit, features) |
| [`@mapsight/lib-redux`](https://github.com/open-mapsight/mapsight/blob/main/packages/lib-redux/README.md)                         | Redux helpers used by core and UI plugins           |
