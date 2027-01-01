# Accessibility

## Which rules apply

Public bodies in Germany follow BITV 2.0 or the law of their state. Both implement EU Directive 2016/2102 and lead to the standard EN 301 549. It numbers the WCAG criteria with a 9 in front: WCAG 1.1.1 is clause 9.1.1.1.

The version that the Official Journal of the EU names is the one that counts. In January 2027, this was V3.2.1 with WCAG 2.1 AA. The newer V4.1.1 from September 2026 uses WCAG 2.2 AA. The [European Commission](https://digital-strategy.ec.europa.eu/en/policies/web-accessibility-directive-standards-and-harmonisation) lists the current state.

## What Mapsight does

- The map has the role `region`, a name and keyboard focus. The option `mapTitle` changes the name.
- The list shows the places on the map as text. Keep it visible next to the map, or offer the same content elsewhere on the page.
- Skip links lead past the map. They are off by default: `createOptions.uiState.skipLinks: true`.

## What the page has to do

- Name its language: `<html lang="de">`.
- Put the map into `<main>`, with a heading before it that says what the map shows.
- Give every control of its own a name in the language of the page.

## Other map libraries

With their default settings, maps on a German page have these problems:

| Library    | Problem                                                   | Fix                                                                                  |
| ---------- | --------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| OpenLayers | The keyboard does not reach the map                       | `tabindex="0"`, `role="region"` and `aria-label` on the target element               |
| OpenLayers | Buttons are called “+” and “–”, with English tooltips     | `aria-label` on the buttons, and the `tipLabel` options of each control for tooltips |
| Leaflet    | The map has keyboard focus, but no role and no name       | `role="region"` and `aria-label` on the container                                    |
| Leaflet    | English button names, and every marker is called “Marker” | `zoomInTitle` and `zoomOutTitle` of the zoom control, `alt` of each marker           |
| MapLibre   | English names of the map and the buttons                  | The option `locale`                                                                  |

## What the checks cannot see

`mapsight-verify` reads HTML. It knows neither colours nor keyboard behaviour. [@mapsight/a11y-audit](https://github.com/open-mapsight/mapsight/blob/main/packages/a11y-audit/README.md) opens the page in a browser and tests keyboard, dialogs, text spacing and narrow windows as well. Use it if the task is an audit.

Even then, some questions need a person. The report lists them.
