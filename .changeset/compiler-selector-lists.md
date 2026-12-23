---
"@mapsight/vector-style-compiler": patch
---

Fix two bugs in rules with comma-separated selectors:

- After `#a, #b {…}`, a later rule for `#b` also changed `#a`.
- `#a, #a [x=1] {…}` applied only if `x` was 1, although `#a` alone should always match.

Compile your style sheets again to get the fix. Check rules with comma-separated selectors, because their result can change. The styles that ship with Mapsight stay the same.

The README now explains which rule wins.
