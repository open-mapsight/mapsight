---
"@mapsight/ui": minor
---

Add options to `PointInputControls`, so hosts can fit it to their map. The defaults keep today's behaviour.

- `visibility="keyboard"` hides the controls like a skip link until the map has keyboard focus (`:focus-visible`, not a pointer click) or focus moves into them. Pointer users click the map instead.
- `help="inline"` shows the instructions above the buttons, `help="none"` leaves them to the host; both drop the help button and dialog. The instructions stay the map's accessible description.
- `layout="compact"` renders the buttons without the card, for small maps where the card would cover the crosshair.

The crosshair now stays visible while focus is in the controls, and the class `ms3-map-target--point-input` is set only while the map has keyboard focus, not after a pointer click. The texts speak of the crosshair instead of the map centre (“Set point at crosshair” / “Punkt am Fadenkreuz setzen”); update host tests that match the old button label or status text.
