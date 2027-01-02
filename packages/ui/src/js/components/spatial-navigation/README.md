# Explore by direction

`SpatialNavigationControl` (`@mapsight/ui/components/spatial-navigation`) is an
opt-in companion control that moves between the visible point features of a
feature source by screen direction. It is meant for keyboard and screen reader
users who cannot point at the map, and complements the feature list rather
than replacing it.

```tsx
import SpatialNavigationControl from "@mapsight/ui/components/spatial-navigation";

<Instance {...props}>
	<SpatialNavigationControl layerId="stops" />
	<App />
</Instance>;
```

It has to be rendered inside the Mapsight store provider (for example as a
child of `Instance`). Without `featureSourceId` it explores the source of the
feature list, with the list's filters applied.

## Keys

The control is one tab stop, the button that names the current feature. Keys
are handled only while focus is on one of the control's own buttons and no
modifier is pressed, so list, map and page keys keep their behaviour.

| Key                 | Action                                                  |
| ------------------- | ------------------------------------------------------- |
| Arrow keys          | Nearest visible feature in that screen direction.       |
| Home                | Visible feature nearest to the map centre.              |
| Page Down / Page Up | Next / previous feature at the same location (a stack). |
| Enter / Space       | On the current-feature button: open its details.        |

The direction and action buttons are outside the tab order but can be
activated with a pointer or from a screen reader's browse mode.

## Behaviour

- **Visibility** is read from OpenLayers at each key press: the filtered point
  features of the source, projected with the live view (centre, resolution,
  rotation, padding) and clipped to the map size. Nothing is visible while the
  layer `layerId` is hidden, removed or outside its zoom range.
- **Ranking** happens in screen pixels, in `@mapsight/core/lib/spatial-navigation/engine`:
  candidates lie within 45° of the direction and are ranked by distance
  plus twice the off-axis offset. Ties fall back to a natural order
  of feature ids, so the result never depends on data order.
- **Rotation**: with `directionFrame="screen"` (default) arrow keys follow what
  is up/right/down/left on screen, and announcements name both, e.g. "north
  (right on screen)". `directionFrame="map"` makes up mean north.
- **Coincident features** (within 6 px) form a stack. A move always lands on
  the stack's first feature and announces "1 of 2 at this location"; Page Down
  steps through it.
- **Hidden current feature**: when a filter or the viewport hides it, the
  button says so and the next move starts from its last screen position. Home
  starts over from the map centre.
- **Selections**: moves set `cursorSelection` (default `preselect`, like list
  arrow keys) and mirror the feature into `markSelection` (default
  `highlight`), so the map draws its hover ring and tooltip and the list row is
  highlighted. Pass `markSelection={null}` to leave the highlight alone (it is
  then only cleared). Enter dispatches the same `select` action as the list,
  so the details open in the configured place and their `FocusScope` returns
  focus to the control when they close.
- **Announcements** go to a polite, atomic `role="status"` region inside the
  control: feature name, distance, direction, origin, visible count and stack
  position. Empty directions are announced too. A repeated message gets a
  trailing no-break space so screen readers read it again.

## Hook points

The control root carries `data-ms3-spatial-nav-visible` (reachable feature
count) and `data-ms3-spatial-nav-current` (current feature id). Tests and the
`map` check of `@mapsight/a11y-audit` use them.

`useSpatialNavigation(settings)` exposes the same state and actions (`move`,
`nearest`, `cycle`, `openDetails`) for a custom UI; `getViewState` replaces the
OpenLayers reader in tests or custom renderers. Of `layerId`, only the `visible`
option counts then.
