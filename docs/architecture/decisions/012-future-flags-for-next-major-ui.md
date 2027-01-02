# Decision 012: Future flags for next-major UI behavior

**Status:** Documented

**Date:** 2026-09-02

## v8 preparation

The [v8 draft](../../integration/UI_V8_MIGRATION.md) adopts the behavior
of all seven JavaScript flags and four Sass switches listed below. Hosts remove
those keys when upgrading. The [upgrade guide](../../integration/UPGRADE_TO_UI_V8.md)
covers the migration. The UI keeps the `future` object and React context for
later majors. The record below describes the 7.x contract.

## Context

`@mapsight/ui` sometimes has to ship **both** an old and a new behavior in the same major: hosts cannot all migrate on
the day we publish. We already mark leftover APIs `@deprecated` and promise “removed in the next major,” but that does
not help when the **runtime behavior** must flip (for example hint.css control tooltips vs an ARIA `Tooltip`).

We needed a host-facing switch that:

- Keeps today’s default so existing embeds do not change
- Lets a host opt into the **next major’s** behavior now
- Does not look like a permanent product setting
- Does not require a remote/experiment flag system

`@mapsight/ui` is on the 7.x line, so the next major is v8. `@mapsight/core` is on the 14.x line (next major v15)
and has the same need, see below.

## Decision

Add a `future` object on `CreateOptions`, following the Remix / React Router **future flags** contract:

```ts
createOptions: {
  future: {
    v8_ariaControlTooltip: true,
    v8_listSearchButton: true,
  },
}
```

Rules:

- Flags are **booleans**. `true` means “v8 behavior now.” Omitted or `false` means today’s behavior.
- Names are `v{major}_{behavior}` (for this line: `v8_*`).
- Use them only for **behavior flips** that must keep both implementations in one major.
- **API removals** stay `@deprecated` in JSDoc. They do not get flags.
- New work uses the new path directly. Do not hide a brand-new control behind a future flag.
- Add a key to `FutureFlags` only in the same change that reads it. An unused flag is a public no-op.
- When that major ships, the flagged behavior becomes the only behavior and the key is deleted.

Flags on 7.x

- `v8_stackedFilters` places filters above the list on mobile and matches keyboard order to visual order.
- `v8_nativeTimeFilter` uses native date inputs and includes the entire final UTC day on submission.

- `v8_automaticHeadings`: derive native heading ranks from `headings.baseLevel` (default 2) and actual titled
  sections. Without the flag, historical heading elements remain. The permanent `headings` preferences stay
  separate from this adoption switch. See [Decision 014](014-automatic-ui-headings.md).
- `v8_attributionText`: `metaData.attribution` renders as HTML by default; hosts set the flag to render it as plain
  text. Markup moves to `metaData.dangerouslySetAttributionHtml`, which is always rendered as HTML and wins when both
  are set. Plain text becomes the only path for `attribution` in v8.
- `v8_ariaControlTooltip`: leftover hint.css call sites (today: RegionSelector) keep CSS tooltips by default;
  hosts set the flag to use the ARIA `Tooltip` now.
- `v8_listSearchButton`: list text search keeps a visible label + input by default (7.x host CSS); hosts set
  the flag to expand from a labeled button. That chrome becomes the only path in v8.
- `v8_unsetRemovesKey`: `unset(path)` keeps the key in the state with an `undefined` value by default (which does
  not survive serialisation and contradicts the state types); hosts set the flag to delete the key of a plain object
  parent instead. Array elements and a plain `set(path, undefined)` do not change. The ui flag is forwarded to the
  core flag below.

`@mapsight/core` has a `future` option on `createMapsightStore` with the same contract, set per store and named for
core's next major (`v15_*`). `@mapsight/ui` forwards the matching ui flags to it, so a ui host only sets the `v8_*`
key; a host that creates the core store itself uses the core key:

- `v15_unsetRemovesKey`: the core behavior behind `v8_unsetRemovesKey`. See the
  [action guide](../../../packages/core/docs/ACTION_GUIDE.md).

Behavior that lives only in the SCSS uses a Sass variable with the same contract, configured with the other
`@mapsight/ui` variables: `$ms3-future-v8-{behavior}: false !default`.

- `$ms3-future-v8-independentTagCounts` lets the Entries option control tag entry counts separately from Groups.
  Set both options to the same value to preserve group-only customizations.
- `$ms3-future-v8-themedIcons`: UI chrome icons keep the colours baked into their SVG files by default; hosts set
  the flag to paint them as CSS masks filled from `--ms3-icon-color*` / `--ms3-theme-color-*`. See the
  [`@mapsight/ui` README](../../../packages/ui/README.md#themed-chrome-icons).
- `$ms3-future-v8-themedSurfaces`: the wrapper, attribution, tool overlay, mini legend, link share, list search
  input and narrow-screen map controls keep their fixed light colours by default; hosts set the flag to take them from
  the `--ms3-*` colour tokens and let form controls follow the host's `color-scheme`. See the
  [`@mapsight/ui` README](../../../packages/ui/README.md#themed-surfaces-and-dark-host-themes).
- `$ms3-future-v8-unifiedSurfaces`: tool overlays, dialogs, popovers, panels, tooltips and the buttons in them keep
  their own borders, corners, shadows, buttons and focus styles by default; hosts set the flag to take them from the
  shared surface and button primitives and their `--ms3-*` tokens. See the
  [`@mapsight/ui` README](../../../packages/ui/README.md#shared-surfaces-and-buttons).

Do **not** add a `"none"` / density option to this bag. Future flags are not a general preference API.

## Consequences

### Positive

- Hosts can adopt a breaking change incrementally and report issues before v8
- The name encodes expiry: a `v8_*` key on a v9 release would be a bug
- One documented place for “what will change in the next major”
- Avoids a growing set of permanent `createOptions` enums (`controlTooltip: "hint" | "aria"`)

### Negative / trade-offs

- `CreateOptions` grows a new public surface that must be threaded into React (components do not read it today)
- Contributors must not treat `future` as a dumping ground for experiments or remote config
- Until v8, two implementations of each flagged behavior stay in the tree

## Alternatives considered

| Option                                                   | Why not                                                      |
| -------------------------------------------------------- | ------------------------------------------------------------ |
| Permanent mode enum (`controlTooltip: "hint" \| "aria"`) | Looks supported forever; we would never dare delete `"hint"` |
| Flip behavior in a minor with no opt-in                  | Breaks embeds that still rely on the old path                |
| Remote / percentage feature flags                        | Host-owned embeds; no flag service; overkill                 |
| Only `@deprecated` JSDoc                                 | Fine for unused exports; does not switch live behavior       |
| `"none"` on the same flag                                | Turns a deprecation switch into a tooltip-density setting    |

## References

- [CreateOptions](../../../packages/ui/src/js/types.ts)
- [Core `future` option](../../../packages/core/src/js/lib/base/future.ts)
- [React Router — future flags](https://reactrouter.com/upgrading/future)
- Hint.css deprecation (first consumer): leftover `ms3-hint--*` vs [`packages/ui/src/js/components/tooltip.tsx`](../../../packages/ui/src/js/components/tooltip.tsx)
