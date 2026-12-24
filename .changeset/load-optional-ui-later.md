---
"@mapsight/ui": minor
"@mapsight/ui-headless": patch
---

Pages with a map download about 50 to 60 KB less JavaScript (gzipped) at the start. Dialogs, the menu of a right click or long press on the map, and the Flatpickr calendars of the time filter now load when they are needed for the first time. With `v8_nativeTimeFilter`, Flatpickr does not load at all.

What a host may notice:

- The first dialog, map menu and calendar appear as soon as their code has arrived, no longer in the same moment. Until then a dialog or menu is cancelled with Escape, or when the visitor goes on with something else. The time filter takes typed dates, keeps them, and says so if a date is wrong. Tests of a host have to wait for them.
- The build has a few more files. Deploy them with the others, and keep those of the previous version for a while, because pages that are still open ask for them. If a file is missing, the map keeps working and logs one error: the browser shows its own context menu from the second try on, the time filter takes typed dates, and a dialog closes again, so that the next click can retry.
- If your bundler config groups vendor code, as in a copied starter, add `tags: ["$initial"]` to the group that matches `react` (Vite 8.1 or newer). Otherwise `react-modal` and `react-aria` stay in the first load, and the page saves only about 15 KB. Hosts that build a single file save nothing, but keep working as before.
- `configureReactModalAppElement()` still sets up all Mapsight dialogs, also before the first one opens, but no longer those of the host. If a host has `react-modal` dialogs of its own, it has to call `ReactModal.setAppElement()` for them itself.
- On phones and in the full map view, the buttons for layers and search only open their dialogs, which cover the buttons there. A second click no longer closes a dialog that is still loading.
