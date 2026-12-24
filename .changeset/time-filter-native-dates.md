---
"@mapsight/ui": minor
"@mapsight/ui-headless": patch
---

The time filter uses the date fields of the browser instead of Flatpickr. They show the user's own date format and language, accept typing, and explain an incomplete or impossible date. Flatpickr's calendar was always German, and without Flatpickr's CSS on the host page it appeared unstyled at the end of the page. `flatpickr` is no longer a dependency of `@mapsight/ui`; hosts can remove its CSS if nothing else uses it.

A range now includes its last day. Before, events that started during that day were missing.

In development, the time filter warns about dates such as `2026-06-01T00:30:00` that have no time zone.
