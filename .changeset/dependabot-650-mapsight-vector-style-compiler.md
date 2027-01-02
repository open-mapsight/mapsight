---
"@mapsight/vector-style-compiler": major
---

Compile `.scss` files with Sass 2 (`sass` `1.109.0` → `2.1.0`, [#650](https://github.com/open-mapsight/mapsight/pull/650)).

Sass 2 removed color functions such as `darken()` and the division with `/`. It writes them into the CSS as they are, so the map cannot draw that color or size. The compiler now warns about both. To prepare your style sheets, compile them with version 13 and fix what Sass reports as `color-functions` and `slash-div`:

- `darken($color, 10%)` → `color.adjust($color, $lightness: -10%)` with `@use "sass:color";`
- `$size / 2` → `math.div($size, 2)` with `@use "sass:math";`

The [Sass changelog](https://github.com/sass/dart-sass/blob/main/CHANGELOG.md#200) lists all other changes.
