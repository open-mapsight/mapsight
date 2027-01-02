# Keyboard point input and reduced motion

`PointInputControls` is an opt-in companion to a point editor. Render it inside
Mapsight's Redux Provider, adjacent to the map or in a map overlay slot:

```tsx
import PointInputControls from "@mapsight/ui/components/point-input";

<PointInputControls featureSourceId="pointInput_featureSource" />;
```

Use the source ID created by `EditorMixin`, with `draw.type: "Point"` and
`draw.replacePrevious: true`. The map must be keyboard-focusable with OL
KeyboardPan/KeyboardZoom interactions (the UI defaults). Tab to the map, pan with
the arrows and zoom with +/−. While the map shows its keyboard focus indicator
(`:focus-visible`), a crosshair marks the view centre; pointer clicks do not show
it. The crosshair also stays while focus is in the controls, so it still shows
where the point will land. Enter or Space
on the focused map, or the visible **Set point at crosshair** button, confirms it. While
the map is still moving (e.g. a keyboard pan), confirmation waits until it stops,
so the point lands under the crosshair. Tab can leave the map normally. The status
reports latitude/longitude once the map stops moving, and says the position is
confirmed while the stored point is at the centre.
The **Keyboard help** button opens the full instructions in a dialog, keeping
the controls usable on small map cards. Configure the modal app element in the
host with `configureReactModalAppElement` from `@mapsight/ui/react-modal-app-element`.
It only covers Mapsight's dialogs: if the host has `react-modal` dialogs of its own,
call `ReactModal.setAppElement()` for them as well.
The instructions also remain attached to the focused map's accessible description.

Three props adapt the controls to the host's map. All defaults keep the existing
behaviour:

| Prop         | Values                                     | Effect                                                                                                                                                                                                                                          |
| ------------ | ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `visibility` | `"always"` (default), `"keyboard"`         | `"keyboard"` hides the controls like a skip link until the map has keyboard focus (`:focus-visible`, not a pointer click) or focus moves into them. They stay in the tab order and the accessibility tree. Pointer users click the map instead. |
| `help`       | `"dialog"` (default), `"inline"`, `"none"` | `"inline"` shows the instructions above the buttons and drops the help button and dialog. `"none"` shows no instructions, for hosts that explain the input elsewhere.                                                                           |
| `layout`     | `"card"` (default), `"compact"`            | `"compact"` renders the buttons alone, without the card, for small maps where the card would cover the crosshair. The status stays for assistive technology.                                                                                    |

The instructions always remain the map's accessible description, and the status
is still announced, whatever these props say.

Confirmation replaces the source's FeatureCollection with a single Point,
projected from the actual OL view/user projection into the editor source's
projection. That projection is read from the VectorFeatureSource bound to
`featureSourceId` in map state (EditorMixin's `projection`, default EPSG:4326);
`featureProjection` overrides it for sources not described there. Collection
metadata is preserved. A named `crs` is written only for non-geographic sources
(older core readers assume EPSG:4326 without one) or to keep an existing `crs`
accurate; geographic sources keep the pointer path's plain GeoJSON. The source must be dedicated to this one-point input.
`mapControllerName`, `featureSourcesControllerName` and `featureId` can be set for
custom controllers and IDs. Disable/unmount these controls outside point-input
mode; multiple simultaneously enabled editors on the same target are unsupported.
Do not render them when the map's keyboard control is disabled.

This uses the same Redux source as pointer input, so host form observers receive
the result. It deliberately does not synthesize pointer events or `drawend`:
OL's public `Draw.appendCoordinates()` supports lines/polygons, not Points.
Hosts depending on `drawend` need to observe the point source for both paths.
The component itself does not modify host form fields. When the map, including
its search, sits inside a CMS `<form>`, see
[Search inside a host form](SEARCH_IN_HOST_FORMS.md).
Restore the initial point as usual before mounting; panning alone never changes that value.

The component reads DOM only in effects, binds Enter/Space to the current map target
(shared with the keyboard drawing tools),
ignores nested controls/modifiers/repeat, and removes listeners/descriptions on
unmount, disable and target replacement. SSR renders the instructions and a disabled
confirmation button without dispatching; hydration enables it after mount. The
keyboard enhancement does not change existing editor/tool defaults.

Core map animate/fit and feature-centering methods honor reduced motion at
execution time. Enabling reduced motion completes the actual pending OL animation
steps with zero duration, retaining the original destination and native callback.
Parallel/serial requests finish in completion order; unrelated direct OL work is
not cancelled. The small adapter for OL's internal animation queue is covered by
real View/Map regression tests and must be checked when upgrading OL; if those
internals disappear it falls back to applying the preference at execution time
only. Native keyboard handlers only consult the preference for key events.
Idle/detached/replaced views release the preference listener. Native OL keyboard pan/zoom choose a zero-duration OL
handler per key event while preserving configured conditions, deltas and normal
durations otherwise. UI scroll requests use `instant` under reduced motion
(`auto` could inherit CSS smooth scrolling). No preference is serialized into SSR
state. Custom OL interactions, kinetic pointer movement, mouse-wheel and
double-click zoom (OL's 250 ms defaults) and external direct `view.animate()`
calls remain the integrator's responsibility.

Automated evidence: core tests exercise queued/in-flight preference changes,
actions, geometry/feature fits, centering, native keyboard duration and no-DOM
execution, plus callback counts, original fit destinations, concurrent/serial
requests and preservation of unrelated animations. UI tests use an actual OL map
and EditorMixin source to pan, confirm,
replace a pointer-created point, validate projections, isolate focus and remount,
and render without a DOM.
These are programmatic checks, not manual browser or
screen-reader acceptance. Host form/CMS integration, overlay placement on small
maps and manual assistive-technology checks remain host release gates.
