# Decision 015: Slots for host content in the built-in app

**Status:** Proposed

**Date:** 2027-01-01

## Context

Many hosts use the built-in `App` and only want to add something: a header, a column, a button on the map. Each way to
do this had a gap:

- **Around the app.** While the map covers the page (`fullscreen`, `mapOnly`), the app is a modal dialog and the rest of
  the page is `inert`. A header on the page is then out of reach.
- **On the map.** Slots such as `MapOverlayTopLeft` were marked as deprecated, without a successor. They passed the
  built-in content as `fallback`, which was not documented, so adding a button could remove the search by mistake.
- **Inside the app.** `AppWrapperStart` and `AdditionalContainerContent` exist for older hosts. The first pushes the map
  beyond the screen, the second replaces internal markup.

Building the whole interface on `Instance` and `Map` solves this, but is a lot of work for one more button.

## Decision

Slots in `createOptions.components` are the supported way to add to the built-in app, also after the next major version.

1. **A slot gets the built-in content.** Render it to add to a place, leave it out to replace it. It is `children`, but
   stays `fallback` in the slots on the map: a second prop there could change what existing hosts show.
2. **Slots are part of the app.** Their components can use the hooks of the app. All of them are there while the map covers
   the page, except the columns.
3. **The app does the layout.** Header and footer keep their height, the map gets the rest, and columns stack on phones.
4. **Errors stay in their slot.** The rest of the app keeps working.
5. **The host decides on semantics.** Slots add no landmarks, headings or skip links.

For behavior, `useAppView()` and the app events are the contract, so that host controls need no internal actions.

An unused slot changes nothing in the markup. So the slots need no future flag
([Decision 012](012-future-flags-for-next-major-ui.md)).

## Consequences

### Positive

- Hosts can add to the app without copying its parts.
- The same slots work with `create()`, `browserEmbed()`, `<Instance>` and server rendering.

### Negative / trade-offs

- What a slot contains is now part of the contract. Moving a built-in control to another corner is a change for hosts.
- There are two names for the same thing, `children` and `fallback`. Only a major version can merge them.
- A tall header leaves little room for the map. In small windows, the view then scrolls.

## Alternatives considered

| Option                                            | Why not                                                                                   |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Props or children of `<App>`                      | With `browserEmbed()`, the host does not render `<App>`                                   |
| Hosts compose the app from its parts              | Each host would have to follow every change of the layout                                 |
| No slots in the next major version                | Hosts would have to build the whole interface to add one button                           |
| Keep the page header usable while the map is open | The app is a modal dialog then, and the header would need the same focus and Escape rules |

## References

- [Extend the built-in app](../../integration/EXTEND_THE_APP.md)
- [`host-slots.test.tsx`](../../../packages/ui/src/js/components/host-slots.test.tsx) — tests of this contract
- [Decision 014](014-automatic-ui-headings.md) — headings in replaced parts
