# Upgrade @mapsight/ui from v7 to v8

This guide covers the breaking changes implemented in the **v8 draft**. The release
date and final scope are still undecided; it does not announce an available npm
release. For proposed removals that are still under discussion, see the
[v8 preparation inventory](UI_V8_MIGRATION.md#decisions-still-open-before-the-cut).

## 1. Prepare the host on v7

Before changing the major version, migrate to the flat embed API and supported
imports below. On a v7 version that provides them, enable the future flags and
the four Sass switches below to preview the v8 behavior.

```ts
const createOptions = {
	future: {
		v8_ariaControlTooltip: true,
		v8_listSearchButton: true,
		v8_attributionText: true,
		v8_automaticHeadings: true,
		v8_unsetRemovesKey: true,
		v8_stackedFilters: true,
		v8_nativeTimeFilter: true,
	},
	headings: {baseLevel: 2},
	uiState: {skipLinks: true},
};
```

In the v7 Sass configuration, add the following settings alongside your icon path.

```scss
@use "@mapsight/ui/src/scss/variables" with (
	$ms3-future-v8-themedIcons: true,
	$ms3-future-v8-themedSurfaces: true,
	$ms3-future-v8-unifiedSurfaces: true,
	$ms3-future-v8-independentTagCounts: true
);
```

Build and review a representative page with your real host CSS. Check the full
page heading outline, list search, layer attributions, keyboard navigation, and
custom icon assets.
A host already using the v8 behavior still needs to delete the flags when it
moves to v8: the old keys and compatibility APIs no longer exist.

When v8 is published, update the host's `@mapsight/ui` dependency and lockfile,
and resolve directly installed `@mapsight/*` packages against the published
release's dependency ranges. The version numbers of core, UI, and add-ons do not
need to match. Rebuild both server and browser bundles, plus the host stylesheet;
do not combine v7 SSR markup or CSS with a v8 client bundle.

The repository starters remain pinned to published v7 packages during this draft.
Treat their dependency pins as v7 examples until the release updates them.

## 2. Replace legacy embed bags and hooks

If the host already passes `{styleFunction, baseMapsightConfig, createOptions}`
to `browserEmbed`, keep that shape. Legacy bags, the default export from
`@mapsight/ui/embed`, and `createEmbedBag` are removed.

Before, on v7:

```ts
import createEmbedBag from "@mapsight/ui/embed";
import browserEmbed from "@mapsight/ui/embed/browser";

const bag = createEmbedBag(styleFunction, coreConfig, {}, uiState, {
	defaultPluginsOptions: pluginOptions,
	hook(context) {
		initializeHost(context);
	},
});
bag.baseMapsightCoreConfig = resolvedConfig;
browserEmbed(container, bag);
```

After, on v7 or v8:

```ts
import type {BrowserEmbedOptions} from "@mapsight/ui/embed";
import browserEmbed from "@mapsight/ui/embed/browser";

const options: BrowserEmbedOptions = {
	styleFunction,
	baseMapsightConfig: resolvedConfig,
	createOptions: {
		uiState,
		useDefaultPlugins: pluginOptions,
		plugins: [["host", {afterCreate: initializeHost}]],
	},
};
browserEmbed(container, options);
```

`useDefaultPlugins: true` uses default plugin options; an options object configures
them. An omitted or `false` value keeps plugin registration explicit. Host plugins
run after the prepended defaults.

Move `embedOptions` into `createOptions` and `embedUiState` into
`createOptions.uiState`. Resolve any host preset/config merges before the call;
there is no automatic precedence between live bag fields and their mirrored
values anymore. Remove `LegacyEmbedBag`, `LegacyEmbedOptions`, `BrowserEmbedInput`,
`normalizeBrowserEmbedOptions`, and `legacyBagToBrowserEmbedOptions` imports.

### Replace the global partial-content event hub

Remove subscriptions to `helpers/global-event-hub` and
`EVENT_PARTIAL_CONTENT_CHANGED` (`page-partial-content-changed`). Events now stay
with their Mapsight instance. For a callback that refreshes host widgets:

```ts
const createOptions = {
	useDefaultPlugins: true,
	partialChangeHandler(event: Event) {
		refreshHostWidgets(event);
	},
};
```

`browserEmbed` registers the partial-content event plugin when defaults are
requested. If you build an explicit plugin list or use `create()` directly,
register `@mapsight/ui/plugins/browser/partial-content-changed-event` explicitly
for `partialChangeHandler` to run. Alternatively, subscribe directly through
`createOptions.appChannelListeners` using `APP_EVENT_PARTIAL_CONTENT_CHANGED`
from `@mapsight/ui/app-channel`; that needs no callback-bridging plugin. Remove
`createHubPartialChangeHandler`: v8 has no process-wide event bridge.

## 3. Delete future flags and configure heading placement

Remove all `v8_*` entries from create options, renderer props and custom
`AppContext` usage. You may omit the empty `future` object. It remains available
for later major releases. Setting a retired flag to `false` cannot restore v7 behavior.

On mobile, filters appear above the list in both reading and keyboard order.
Check custom styles for `.ms3-additional-container` at narrow widths.
The time filter uses native date fields and submits the upper bound as
`23:59:59.999Z` on the selected day. Existing ISO bounds stay unchanged
until the form is submitted. Remove any Flatpickr customizations for this form.
The count aggregator has its own date controls.

A layer's `metaData.attribution`
renders as plain text, so move HTML attributions to
`metaData.dangerouslySetAttributionHtml` (or `metaDataWithAttributionHtml`).
`unset(path)` deletes the key of its parent object instead of leaving it with an
`undefined` value.

Keep page-outline preferences:

```ts
const createOptions = {
	headings: {baseLevel: 3}, // first Mapsight heading below a host h2
	uiState: {
		pageTitle: {show: false}, // the host supplies the title
		list: {renderGroupAs: "auto"},
	},
};
```

`baseLevel` defaults to 2. An enabled, nonempty Mapsight title (`pageTitle.show`) takes that rank and
advances its content one rank. Change a fixed `renderGroupAs: "h3"` to `"auto"`
if list groups should follow their surrounding section. Explicit tags remain
explicit; falsy grouping values continue to disable grouping.

For custom React composition:

- Remove `enabled` from `HeadingsProvider`; it always resolves contextual headings.
- Replace `<Heading fallbackAs="h3">` with `<Heading>` for a contextual rank,
  or `<Heading as="h3">` to deliberately keep a fixed element.
- Replace `useHeadingLevel(3)` with `useHeadingLevel()` and
  `useHeadingElement("switcher", "h3", explicitAs)` with
  `useHeadingElement("switcher", explicitAs)`.
- Remove branches using `useAutomaticHeadings`; automatic headings are unconditional.
- Keep forwarding supplied `headlineAs` and `id` props from replacement headers.

Use the **same `headings` options on server and client**; they are not serialized
in `data-dehydrated-state`. Custom renderers should pass renderer props into
`AppContext` on both sides. Review CSS targeting fixed `h2`/`h3` tags and prefer
component classes where the style is independent of heading rank.
See [Heading hierarchy](../../packages/ui/docs/HEADINGS.md) for scopes and overrides.

## 4. Recompile styles and migrate tooltips

Delete `$ms3-future-v8-themedIcons` from Sass `with` blocks. Chrome icons always
use CSS masks filled from theme tokens:

```scss
@use "@mapsight/ui/src/scss/variables" with (
	$ms3-iconPath: "~@mapsight/ui/dist/img/"
);
@use "@mapsight/ui/src/scss/default";
```

Keep your bundler's existing asset-path convention. Remove `$ms3-hintPrefix`,
`$ms3-hintFontFamily`, `$ms3-hintDefaultColor`, `--ms3-hint-*` overrides, and imports
of `blocks/hint`. You can remove a host's direct `hint.css` dependency once its
v7 Mapsight styles and any independent hint.css usage are gone.

Custom chrome icons now contribute only their shape; multicolour artwork needs a
separate rendering approach. Serve masks from the page origin, as data URIs, or
with CORS headers. Overrides that used `background-image` must target the mask's
actual box and set `mask-image` / `-webkit-mask-image`; some controls draw that
box on a pseudo-element. See [Themed chrome icons](../../packages/ui/README.md#themed-chrome-icons)
for box locations, token overrides, and forced-colors behavior.

Replace a host's `HintTooltip` or `ms3-hint--*` usage with `Tooltip`. Name the
trigger itself rather than relying on tooltip text as its accessible name:

```tsx
import Tooltip from "@mapsight/ui/components/tooltip";

<Tooltip text="Center map on a region" placement="right">
	<button
		type="button"
		aria-label="Center map on a region"
		onClick={centerMap}
	>
		<span aria-hidden="true">⌖</span>
	</button>
</Tooltip>;
```

RegionSelector already uses this tooltip path. Recheck host layout rules that
relied on the extra `ms3-flex*` classes formerly emitted by MapRow and
MainContainer; style `ms3-map-row` / `ms3-main-container` or use the supplied theme.

### Host themes and tag counts

Remove `$ms3-future-v8-themedSurfaces` and `$ms3-future-v8-independentTagCounts`
from Sass `with` blocks. Check the wrapper, map controls, search and attribution
against your host's [colour tokens](../../packages/ui/README.md#themed-surfaces-and-dark-host-themes).
The tag switcher reads `$ms3-option-showFeatureCountsInTagSwitcherEntries`
independently of `$ms3-option-showFeatureCountsInTagSwitcherGroups`. If a
custom group setting previously controlled both counts, give both options
that value to keep the same output. Both default to `never`.

### Shared surfaces and buttons

Delete `$ms3-future-v8-unifiedSurfaces` from Sass `with` blocks; Sass rejects a
variable the module no longer declares. On v7, set it to `true` to preview the
v8 look with your host CSS.

Tool overlays, modals, native and popover dialogs, the layer switcher, search
results, the filter panel, the list options popover, the map point menu, the
place actions and tooltips always take their look from the shared surface and
button primitives. Internal buttons render the `Button` component, so they carry
`ms3-button ms3-button--{variant}` next to their own class.

Restyle them through the tokens instead of per-component overrides:

```css
:root {
	--ms3-surface-radius: 4px;
	--ms3-surface-border: 1px solid #c4c9cf;
	--ms3-surface-shadow: 0 2px 8px rgb(0 0 0 / 20%);
	--ms3-button-primary-background: #0b5cad;
	--ms3-control-border-color: #6b7580;
	--ms3-focus-ring-color: #0b5cad;
}
```

Keep 4.5:1 for text and 3:1 for button boundaries, field borders and the focus
ring against `--ms3-background-color` and `--ms3-background-highlight-color`.
See [Shared surfaces and buttons](../../packages/ui/README.md#shared-surfaces-and-buttons)
for all tokens and their defaults.

Then review host CSS written against the 7.x look:

- Rules for `.ms3-dialog-close-button`, `.ms3-layer-switcher__close-button`,
  `.ms3-feature-selection-info__close-button`, `.ms3-map-tool-action`,
  `.ms3-link-share__button`, `.ms3-link-share__input`,
  `.ms3-point-input-controls button`, `.ms3-list-options__reset` and
  `.ms3-place-actions__copy` that restyled border, background, colour, size or
  focus may now fight the shared variants. Delete them, or move what you still
  need to the tokens. The classes stay as hooks for layout.
- These button classes no longer style a button on their own. If your own markup
  uses one, render `Button` from `@mapsight/ui/components/button`, or add the
  classes of its variant:
  `class="ms3-button ms3-button--close ms3-dialog-close-button"`.
- The close buttons are a 36 × 36 × in the text colour. The blue `reset.svg`
  tab (42 × 34) and the `::before`/`::after` lines of the feature selection info
  close button are gone; colour the × with `color`.
- The link share icon is drawn in `currentColor`; drop overrides of its
  `path[fill]` and `path[stroke]`.
- Every button target is at least 36 px, and the tool overlay, dialogs and
  panels have a border, the surface shadow and 12 px padding. Check tight host
  layouts, for example tool overlays on small maps.
- Focus rings come from `--ms3-focus-ring-color`, `-width` and `-offset`.
  Elements flush with the edge of a clipping container draw the ring inside.
  Disabled buttons fade their colours, not their opacity.
- Map point menu rows take their hover background from
  `--ms3-menu-item-background-hover` instead of the undocumented
  `--ms3-map-point-menu-hover`.
- `NativeDialog` and `PopoverDialog` are centred or anchored surfaces unless the
  host styles them; host classes keep precedence.
- The `focus-ring.ring-or-legacy` Sass mixin is gone; use `focus-ring.ring` or
  `focus-ring.focus-visible`.
- Host markup can use the same primitives: `.ms3-surface` with `__header`,
  `__title`, `__close`, `__body`, `__footer` and `__menu-item`, and `Button`
  from `@mapsight/ui/components/button`.

## 5. Migrate list rows and search behavior

`overrideListHtml` and `__overrideListHtmlProp` no longer inject a custom HTML row.
Move presentation data into standard feature properties and use React composition
when default content is insufficient:

```ts
// Before: a CMS-generated row string.
const oldProperties = {overrideListHtml: "<strong>Library</strong>"};

// After: data for the standard FeatureListItem and its native selection button.
const properties = {name: "Library", listInformation: "Open today"};
```

`itemAs` remains a **row wrapper**, not a full item replacement. Low-level
`FeatureListItem` also exposes `headAs` / `contentAs` composition props.
Replace `withKeyboard` with FeatureList's internal navigation
(`enableKeyboardControl`) and use
`components/feature-list/hooks/useSelectFeature` for custom React selection
controls. The hook must run inside a Mapsight instance's Redux/AppChannel context.

List search now starts as a labeled button. Opening it focuses the search field;
an existing query starts expanded. Update CSS and host automation that assumed
an always-visible label/input. The search field's reset clears its query; the
list-options popover's reset clears tags and custom sorting **without clearing
search**, and its active-filter count excludes the query.

## 6. Update remaining imports and types

All paths below are relative to `@mapsight/ui/`:

| Old import                                                        | Supported import / replacement                                                                                                   |
| ----------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `components/contexts`                                             | `helpers/components` (`MapsightUiComponents`, context helpers)                                                                   |
| `components/helping/app-channel`                                  | `app-channel`                                                                                                                    |
| `components/feature-list/filtering`                               | Named `filterFeatures` from `components/feature-list/hooks/usePaginatedFilteredFeatures`                                         |
| `components/feature-list-item/DistanceLabel`                      | `components/distance-label`                                                                                                      |
| `components/place-actions/supports-geo-protocol`                  | Named helpers from `helpers/geo-protocol`                                                                                        |
| `hooks/useMapViewportSyncForBottomSheet`                          | Default `useMapViewportSync` from `hooks/useMapViewportSync`; use `UseMapViewportSyncOptions` / `UseMapViewportSyncResult` types |
| Coordinate formatting exports from `plugins/browser/marked-point` | `formatLonLat`, `formatCoordinateSpellings`, `CoordinateSpellings` from `helpers/coordinates`                                    |
| Default `filters/tag-filter` singleton                            | Named `createTagFilterFunction`; create one filter per Mapsight instance                                                         |
| Named/default `ListToggleButton`                                  | Named `MainPanelListToggleButton` inside the main-panel context, or a host-owned control                                         |

Replace `MapsightCoreState` with core `State` for runtime state or UI `MapsightConfig`
from `@mapsight/ui/config/schema` for config input. Replace `MapsightCoreReducer`
with Redux `Reducer<S, MapsightCoreAction>` for a concrete slice type.
`MapsightUiAppReducer` remains available.

Deprecated overlay fallback and layout-slot APIs are retained in this draft;
check the [open scope decisions](UI_V8_MIGRATION.md#decisions-still-open-before-the-cut)
before migrating those integrations. Core/lib-js deprecations follow their own
major releases; deep core imports remain supported.

## 7. Verify the complete host before deploying

- [ ] Remove obsolete keys from JavaScript configuration as well as typed objects;
      TypeScript excess-property checks do not catch every shared config object.
- [ ] Clean-build the host and linked UI packages, and clear bundler caches when
      switching linked checkouts. See [Linked host apps](../development/LINKED_HOST_APPS.md).
- [ ] Hydrate a freshly rendered page without mismatches; test several embeds with
      different heading base levels on the same page.
- [ ] Inspect the full page heading outline with details, dialogs, and sheets open.
- [ ] Test list search open/clear/Escape, tag/sort reset, row selection and arrow
      navigation, and host partial-content callbacks.
- [ ] Tab through skip links and their map/list/search destinations. They are
      enabled by default when targets are available; set `uiState.skipLinks: false`
      explicitly if the host supplies equivalent navigation.
- [ ] Test tooltips with keyboard and pointer; inspect custom icons and contrast
      in normal and forced-colors modes.
- [ ] Open tool overlays, dialogs, panels and popovers with the host CSS; check
      close buttons, focus rings, target sizes and contrast against your tokens.
- [ ] Deploy matching browser JS, CSS, and server-rendering bundles together;
      invalidate cached SSR fragments from the previous major.
