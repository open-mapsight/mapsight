---
"@mapsight/a11y-audit": patch
---

Fix false passes and false positives in `@mapsight/a11y-audit` checks:

- Preserve scenario state before running the `dialogs` check instead of unconditionally reloading the page, and re-run scenario setup when a dirty dialog forces a recovery reload.
- Report a `focus/expected-target` failure when `expectFocusWithin` matches no elements (and check containment across all matched containers).
- Handle initially expanded triggers (`aria-expanded="true"`) cleanly in `dialogContract` without false positives and restore their initial state.
- Exclude disabled axe rules (`axeDisableRules` and unrequested `experimental`/`deprecated` rules) from `axeRules` and WCAG coverage counts.
- Wrap `textSpacingCheck` style injection cleanup in `try`/`finally` and scope comma-separated root selectors with `:is(...)`.
