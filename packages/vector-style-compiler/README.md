# Mapsight vector styles

> **Package:** `@mapsight/vector-style-compiler` · **Hub:
> ** [Documentation index](https://github.com/open-mapsight/mapsight/blob/main/docs/README.md)

Creates JavaScript code that can be used as a `styleFunction` in Mapsight by
transforming a subset of CSS.

**Deep dive:
** [ARCHITECTURE_DEEP_DIVE.md](https://github.com/open-mapsight/mapsight/blob/main/packages/vector-style-compiler/docs/ARCHITECTURE_DEEP_DIVE.md) ·
**Consumer:** [
`@mapsight/traffic-style`](https://github.com/open-mapsight/mapsight/blob/main/packages/traffic-style/README.md), [
`@mapsight/core`](https://github.com/open-mapsight/mapsight/blob/main/packages/core/README.md)

## Command line

```sh
vector-style-compiler styles.scss --name styles --output src/generated
```

The command writes the CSS (`<name>.css`) and the JavaScript module (`<name>.js`) to the output folder. The input is a
`.scss`, `.sass` or `.css` file.

| Option            | Default                      | Description                                                                            |
| ----------------- | ---------------------------- | -------------------------------------------------------------------------------------- |
| `-o`, `--output`  | `tmp/mapsight-vector-styles` | Output folder                                                                          |
| `-n`, `--name`    | `default`                    | Name of the two output files                                                           |
| `-i`, `--include` | `node_modules`               | Folders in which Sass looks for imports, separated by commas                           |
| `--declarations`  | off                          | Write [renderer-independent output](#renderer-independent-output)                      |
| `--watch`         | off                          | Compile again when the input file changes. Changes in files it imports are not noticed |

## Renderer-independent output

Use `vector-style-compiler styles.scss --declarations --name styles --output src/generated` to generate an ES module for [MapLibre on web and native](https://github.com/open-mapsight/mapsight/tree/main/packages/maplibre#shared-vector-styles). The programmatic equivalent, `compileStyleDeclarations(css, {onWarning})`, returns the source text of that module. The default compiler and CLI output continue to create OpenLayers styles.

Import the generated default export and call `declarations(env, properties, geometryType, styleName)` to obtain the grouped declarations for one feature. It uses the same selectors, expressions and cascade as the OpenLayers compiler. Provide any runtime icon functions used by the stylesheet through `env`. The generated module has no imports. Compile only trusted build inputs because Mapsight expressions can include JavaScript.

## How it Works

The package compiles a CSS subset into a JavaScript module providing an efficient OpenLayers `styleFunction` with
built-in caching.

```
┌─────────────────────────────────────────────────────────────────┐
│                         DEVELOPER WORKFLOW                      │
├─────────────────────────────────────────────────────────────────┤
│                                                                 │
│  Define styles in CSS subset (supports custom properties):     │
│                                                                 │
│    * { fill-color: red; }                                      │
│    #myStyle { image-type: circle; circle-radius: 5;            │
│               circle-fill-color: red; }                        │
│    :selected { stroke-color: green; }                          │
│    [state="hover"] { fill-color: orange; }                     │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
                              ↓
┌─────────────────────────────────────────────────────────────────┐
│              COMPILE TIME (CSS → JavaScript)                    │
├─────────────────────────────────────────────────────────────────┤
│                                                                 │
│  Input: CSS string                                              │
│  Output: JavaScript function that renders to OL Styles         │
│                                                                 │
│  Pipeline:                                                      │
│  ┌─────────┐  ┌─────────┐  ┌─────────┐  ┌─────────┐            │
│  │CSS String│→ │Parse to │→ │Build    │→ │Generate │            │
│  │          │  │Rules    │  │Tree     │  │Code     │            │
│  └─────────┘  └─────────┘  └─────────┘  └─────────┘            │
│                                              ↓                  │
│                                         ┌──────────────┐         │
│                                         │Wrap in       │         │
│                                         │Template:     │         │
│                                         │ import OL    │         │
│                                         │ import cache │         │
│                                         │ export fn   │         │
│                                         └──────────────┘         │
│                                              ↓                  │
│                                         Pre-compiled            │
│                                      JavaScript Module          │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
                              ↓
┌─────────────────────────────────────────────────────────────────┐
│              RUNTIME (Features → OL Styles)                     │
├─────────────────────────────────────────────────────────────────┤
│                                                                 │
│  Input: Feature (geometry + properties), Environment            │
│  Output: Array of OL Style objects                              │
│                                                                 │
│  For each feature:                                              │
│                                                                 │
│  1. Filter feature properties                                   │
│  2. Compute hashes (env, props, geometry type, volatile calcs)  │
│  3. Check 3-level LRU cache                                     │
│  4. Execute declarationFunction if cache miss                  │
│  5. Build OL Style objects                                      │
│  6. Return styles                                               │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
```

### Runtime dependencies of generated modules

Compiled style modules import `@mapsight/lib-ol` and the `ol/style/*` constructors used by the stylesheet, so applications must install `@mapsight/lib-ol` and `ol` as runtime dependencies.

Since `@mapsight/vector-style-compiler` **13.3.0**, the small path and string-replacement helpers (`get` / `replace`) are emitted inline when used, so generated modules no longer import `@mapsight/lib-js`. Modules generated by releases **before 13.3.0** imported `@mapsight/lib-js/object/getPath` (and `@mapsight/lib-js/string/replace`), which requires `@mapsight/lib-js` as a direct dependency under strict package managers such as pnpm until the module is regenerated.

## Supported CSS Syntax

### Supported Selector Types

```css
/* @formatter:off */
/* Universal selector (any feature) */
* { ... }

/* Style selector (ID) */
#myStyleName { ... }

/* State selector (pseudo-class) */
:selected { ... }
:highlighted { ... }

/* Props selector (attribute) */
[state="hover"] { ... }                      /* simple equality */
[props|name="Road"] { ... }                  /* nested props path */
[prop|stroke-width="2"] { ... }              /* literal props key */
[env|zoom="5"] { ... }                       /* nested env path */
[env-prop|primaryColor="1"] { ... }          /* literal env key */
[geometry|type="Point"] { ... }              /* geometry type */
[|js="props['id'] > 100"] { ... }            /* JavaScript expression */

/* Negation */
:not([state="hover"]) { ... }
:not([geometry|type="LineString"]) { ... }

/* Combinations (space = AND) */
#myStyle [state="hover"] { ... }
[geometry|type="Point"] .icon { ... }
/* @formatter:on */
```

### Which rule wins

If several rules set the same property for a feature, these are compared in order until one decides. It is not the specificity of CSS:

1. A rule with a style name (`#roads`) wins over one without.
2. A rule with a pseudo-state (`:selected`) wins over one without.
3. A rule with conditions (`[x=1]`, `:not(…)`) wins over one without. The number of conditions does not matter.
4. The later rule wins.

Every selector in a comma-separated list counts as its own rule.

### Feature property paths

Mapsight resolves **feature properties** (`props`) and **style environment** (`env`) separately from
**style declaration names** (custom CSS properties such as `stroke-width:` on the left-hand side of
a rule).

Unquoted kebab-case in selectors and `attr()` arguments is split on `-` into **nested paths**
(accessed with optional chaining in generated code):

| Syntax               | Reads                      |
| -------------------- | -------------------------- |
| `attr(stroke-width)` | `props.stroke?.width`      |
| `[stroke-width="2"]` | `props.stroke?.width == 2` |
| `attr(path-to-test)` | `props.path?.to?.test`     |

That differs from GeoJSON keys such as Simplestyle's flat `"stroke-width"` property. Use a **literal
key** form when the feature property name contains hyphens but is not nested:

- **Nested props path** — selector: `[stroke-width="2"]`, value: `attr(stroke-width)` →
  `props.stroke?.width`
- **Literal props key** — selector: `[prop|stroke-width="2"]`, value: `attr("prop|stroke-width")` or
  `attr('stroke-width')` → `props['stroke-width']`
- **Nested env path** — selector: `[env|zoom="10"]`, value: `attr(--env-zoom)` → `env.zoom`
- **Literal env key** — selector: `[env-prop|stroke-width="2"]`, value:
  `attr("env-prop|stroke-width")` or `attr(--env-'stroke-width')` → `env['stroke-width']`

Literal selector prefixes register the key in `allowedProps` and style-cache hashing. Prefer
`prop|` / `env-prop|` over `|js` for property checks.

**Style declaration names** (left-hand side) always use hyphen nesting for the OpenLayers style
object — `stroke-width: 2` compiles to `{ stroke: { width: 2 } }` regardless of how feature props
are read on the right-hand side.

#### SCSS / Sass notes

The CLI compiles `.scss` before the style compiler. Keep these constraints in mind:

- **Quote `attr()` arguments that contain `|`** — Sass treats `|` specially inside function calls:
  `attr("prop|stroke-width")`, not `attr(prop|stroke-width)`.
- **Use `env-prop|`, not `env|prop|`** — only one `|` is valid in Sass attribute selectors; chained
  pipes fail SCSS compilation.
- **Selector prefixes work unquoted in SCSS** — `[prop|stroke-width]` and `[env-prop|zoom]` are fine.
- **Quoted selector attribute names** (`['stroke-width']`) are not valid Sass; use `[prop|stroke-width]`
  instead.

Example (Simplestyle-style flat keys):

```scss
/* @formatter:off */
#features {
	[prop|stroke-width] {
		stroke-width: attr("prop|stroke-width");
	}

	[prop|stroke-opacity] {
		stroke-opacity: attr("prop|stroke-opacity");
	}
}
/* @formatter:on */
```

### Warnings

The compiler reads selectors and values more simply than a browser. It warns about parts of a style sheet that it drops
or that never have an effect, and names the selector. The generated module stays the same. The CLI prints the warnings;
`compile(css, {onWarning})` passes them to a callback. Common causes:

| Style sheet                     | Why it has no effect                                                        |
| ------------------------------- | --------------------------------------------------------------------------- |
| `#places[state="select"]`       | Parts of a selector need a space between them: `#places [state="select"]`   |
| `[name^="a"]`, `[zoom>5]`       | `=` is the only operator. Use `[\|js="env.zoom > 5"]` for other comparisons |
| `@media`, `@supports`, `@layer` | At-rules are dropped with their content                                     |
| `text-align: center`            | Unknown property. Names follow OpenLayers: `text-textAlign`                 |
| `icon: circle`                  | `icon`, `circle`, `text` etc. only take `none` or `unset`. Use `image-type` |
| `fill-color: var(--brand)`      | CSS variables are not available. Use Sass variables                         |

### Property Examples

<!-- markdownlint-disable MD013 -->
<!-- prettier-ignore -->
```css
/* @formatter:off */
/* MapBox-like custom properties */
fill-color: red;
fill-color: attr(color); /* props['color'] */
fill-color: attr(--env-primaryColor); /* env['primaryColor'] */
stroke-width: attr(
	"prop|stroke-width"
); /* props['stroke-width'] — quote in SCSS */

image-type: circle; /* selects the point symbol */
circle-radius: 5;
circle-fill-color: red;
circle-radius: calc(zoom * 2 + 3); /* JavaScript expression */

stroke-color: replace("pattern", "X", "attr(id)"); /* string replace */

text-text: attr(--env-title); /* dynamic text */
text-text: attr("env-prop|title"); /* literal env key — quote in SCSS */

/* Complex nested properties */
image-type: icon;
icon-src: "path/to/icon.png";
icon-sizeX: 32;
icon-sizeY: 32;
icon-offsetX: attr(offsetX);

/* Runtime icons (async-loaded, cache-aware) */
icon-src: calc(mapsightRuntimeIcon(attr(mapsightIconId), "default"));

/* Regular polygons, stars, crosses and rotated line arrowheads */
image-type: regularShape;
regularShape-points: 3;
regularShape-radius: 6;
regularShape-angle: 0;
regularShape-fill-color: #0071ad;
/* @formatter:on */
```

<!-- markdownlint-enable MD013 -->

`image-type` (`circle`, `icon`, `regularShape` or `none`) selects the point symbol; points of a style without it are not drawn, even if it sets `circle-*`, `icon-*` or `regularShape-*` properties. The compiler warns about such styles. Use camelCase `regularShape-*` in stylesheets so keys match the OpenLayers `RegularShape` constructor map; paired with `geometry: intermediateSegmentEnds` (see [Derived geometries](#derived-geometries)), `regularShape` draws rotated directional arrowheads along lines.

See full list of supported properties in [Custom CSS properties](#custom-css-properties).

### Volatile `calc()` helpers

Some `calc()` expressions call helpers whose return value can change without
feature props or map env changing — for example runtime icons that return a
placeholder synchronously and resolve to a real data URL asynchronously.

The compiler detects registered volatile helpers (currently
`mapsightRuntimeIcon`) and emits a
`volatileHashFunction` alongside the usual `declarationHashFunction` and
`declarationFunction`. When a stylesheet has no volatile calcs, the function
body is empty and always returns `createHash([])`.

At runtime, the volatile hash is folded into the **L1 cache key**. When an
icon finishes loading, only features whose resolved icon URL changed get a
cache miss and are restyled — not the entire map.

Volatile helpers must stay synchronous from the style function's perspective
(they may schedule async work internally, but must return a string immediately).
Pair them with a map re-render callback when the async result is ready.

### Derived geometries

A style group can draw on a geometry derived from the feature's own with
`geometry`. Point derivations place icons or labels along lines and polygon
rings: `vertices`, `firstVertex`, `lastVertex`, `segmentStarts`,
`segmentEnds`, `intermediateSegmentStarts` and `intermediateSegmentEnds`
(rotated along the segment).

`extrusionRoof`, `extrusionLitWalls` and `extrusionShadedWalls` draw polygons
as pseudo-3D blocks seen slightly from the south: the roof is the footprint
moved north by `extrusion-height` map units, and the south-, east- and
west-facing walls connect it to the footprint. With light from the north-west,
west-facing walls are lit and the others shaded. Points and lines keep their
own geometry as roof and get no walls. Missing, non-numeric, non-finite or
non-positive heights draw a flat footprint without walls. Inner rings retain
their roof openings and get visible courtyard walls.

These derivations require **`@mapsight/lib-ol` 4.3.0 or later**. The compiler
already passes both properties through; version 13.1.0 adds their documentation
and IDE metadata.

This is a fixed pseudo-3D convention intended for **north-up maps**: displacement
and binary lighting stay anchored to map coordinates, so rotating the view
rotates the extrusion direction on screen. Height is measured in projection
units, not ground metres. In EPSG:3857, a ground metre spans approximately
`1 / cos(latitude)` map units (with latitude expressed in radians).

Give roofs a higher `zIndex` than both wall passes, and the shaded tint a higher
`zIndex` than the wall base colour. OpenLayers batches these indexes across
features, so this also keeps rear walls below foreground roofs for blocks of
equal height. The recipe does not depth-sort intersecting wall faces, blocks
with different heights or transparent roofs. Raise the vector layer's `renderBuffer`
(pixels) when `extrusion-height / resolution` can exceed it: OpenLayers culls
features by their original footprint, and a tall block can extend into the
viewport even when its footprint is outside it.

<!-- prettier-ignore -->
```scss
/* @formatter:off */
[kind="stall"] {
	geometry: extrusionRoof;
	extrusion-height: 1.2;
	fill-color: attr(fill);
	zIndex: 2;

	.wall-lit {
		geometry: extrusionLitWalls;
		extrusion-height: 1.2;
		fill-color: attr(fill);
		zIndex: 0;
	}

	/* Each wall: the stall's colour, darkened by a translucent layer */
	.wall-shaded,
	.wall-shaded-tint {
		geometry: extrusionShadedWalls;
		extrusion-height: 1.2;
		fill-color: attr(fill);
		zIndex: 0;
	}

	.wall-shaded-tint {
		fill-color: rgba(0, 0, 0, 0.4);
		zIndex: 1;
	}
}
/* @formatter:on */
```

### Interaction emphasis

`fill-minOpacity` and `stroke-minOpacity` set a lower bound on the effective
paint alpha, applied after `fill-opacity` / `stroke-opacity`. Unlike opacity,
which multiplies the color's alpha, they can make a transparent color visible
while keeping its RGB channels. `stroke-widthOffset` adds pixels to whatever
stroke width the cascade resolved, including widths read from feature
properties. Together they emphasize hovered or selected features without
replacing data-driven colors:

<!-- prettier-ignore -->
```scss
/* @formatter:off */
#features {
	[fill] {
		fill-color: attr(fill);
	}

	[state="select"] {
		stroke-widthOffset: 4;
		stroke-minOpacity: 1;
		fill-minOpacity: 0.3;
	}
}
/* @formatter:on */
```

The `polygonInteractionEmphasis` mixin of `@mapsight/traffic-style` applies
such defaults to polygons. The properties are materialized by
`@mapsight/lib-ol`, so they need a release of it that supports them.

## Diagnostics and style debugging

Diagnostics mode is opt-in and meant for development and tooling. It records
where every compiled rule and declaration came from, so you can answer "why did
this feature draw that way?". Without it the compiler collects no provenance and
the output is byte-identical to a build without the option.

```sh
vector-style-compiler src/style.scss --name style --diagnostics
```

The CLI then compiles Sass with a source map and prints warnings with their
SCSS location, e.g.
`src/style.scss:24:2: warning: Style "features" declares circle-radius ... [missing-image-type]`.
The option cannot be combined with `--declarations`.

Node.js tooling can use the same Sass setup from
`@mapsight/vector-style-compiler/sass`: `compileScssFile(file, options)` and
`compileScssString(source, file, options)` return `{css, sourceMap}` with source
names relative to `sourceRoot`. When compiling untrusted input, e.g. text from
an editor in a development server, pass `importRoot`: `@use` and `@import` then
only load files inside that directory (symbolic links included).

The generated module behaves like the production module but

- annotates each branch and assignment of the declaration program with the rule
  and SCSS line it comes from, on separate comment lines (the diff against the
  production output only adds lines), and
- exports `mapsightStyleDiagnostics`: rules with source ranges, the evaluation
  plan of the generated style function, and structured diagnostics.

```ts
import compile, {
	analyzeMapsightVectorStyle,
} from "@mapsight/vector-style-compiler";
import * as sass from "sass";

const {css, sourceMap} = sass.compile("style.scss", {
	sourceMap: true,
	sourceMapIncludeSources: true,
});

const program = compile(css, {
	diagnostics: true,
	sourceMap, // ranges point at the SCSS; without it they point at the CSS (`sourceFile`)
	onDiagnostic: (d) => console.warn(d.source, d.message),
});

// Same data without generating code:
const provenance = analyzeMapsightVectorStyle(css, {sourceMap});
```

Source ranges use 1-based lines and columns with an exclusive end. Mixins and
partials map to the file that defines the declaration. Structured diagnostics:

| Code                 | Severity | Meaning                                                                                                                                                                              |
| -------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `missing-image-type` | warning  | A style declares `circle-*`, `icon-*` or `regularShape-*` but no `image-type`, so no point symbol is drawn. Points at the first ineffective declaration; `related` lists the others. |
| `source-warning`     | warning  | The compiler ignores a part of the style sheet or reads it in another way than CSS does, such as an unknown property or a selector that never matches.                               |

In diagnostics mode, compile errors are thrown as `VectorStyleCompileError` with
the `source` range of the failing rule.

### Explaining a feature's style

`explainFeatureStyle(feature, state, compiledRules)` replays the generated style
function for one feature and returns the matched selectors in cascade order,
overridden declarations, the winning declaration per visual property (`fill`,
`stroke`, `image`, `text`, `zIndex`, `other`) with its source range, the
properties the style function actually sees, and the warnings that apply. If a
check or a value throws, the style function draws nothing for the feature, and
`runtimeError` has the message. The function has no Node.js dependencies and can
run in the browser:

```ts
import explainFeatureStyle from "@mapsight/vector-style-compiler/explainFeatureStyle";

import style, {mapsightStyleDiagnostics} from "./generated/style.js";

// compiled with diagnostics

const explanation = explainFeatureStyle(
	feature, // OpenLayers feature or {properties, geometryType}
	{selection: "select", env: {style: "features"}}, // or just "select"
	mapsightStyleDiagnostics,
);
explanation.byCategory.image; // winning circle-*/icon-*/image-type declarations
explanation.overridden[0]?.overriddenBy?.source; // where the override is written
```

It evaluates conditions and values with `new Function`, using the same
expressions as the generated code, so use it in development tooling only. The
[vector style playground](https://github.com/open-mapsight/mapsight/tree/main/apps/vector-style-playground)
is an interactive debugger built on this API.

## Caching

High-level 3-level LRU caching strategy:

- **Level 1 (Coarse)**: env + volatile calc values + geometry type + props (~95% hit, size 100)
- **Level 2 (Fine)**: declaration hashes (~92% hit, size 100)
- **Level 3**: OL Style objects (clone, ~98% hit, size 100)

L1 stores fully materialized styles. Volatile calcs (see above) are hashed
separately so async value changes invalidate only the affected features.

**Example** (10k features, 50 styles, 10 zooms):

- 9500 L1 hits: instant
- 400 L1 miss → L2 hit: fast clone/construct
- 100 full execution

Average <1μs/feature, configurable sizes.

## Docs

#### IDE metadata

The package ships generated IDE metadata for Mapsight vector styles:

- `dist/mapsight-vector-style.css-data.json` for VS Code-compatible CSS custom
  data.
- `dist/mapsight-vector-style.web-types.json` for JetBrains Web Types.

JetBrains IDEs can discover the Web Types metadata automatically through the
package's `web-types` field once the package is installed.

VS Code users can reference the CSS custom data file from workspace settings:

```json
{
	"css.customData": [
		"./node_modules/@mapsight/vector-style-compiler/dist/mapsight-vector-style.css-data.json"
	],
	"scss.customData": [
		"./node_modules/@mapsight/vector-style-compiler/dist/mapsight-vector-style.css-data.json"
	]
}
```

Maintainers working on the generated metadata can use
[IDE_SUPPORT.md](https://github.com/open-mapsight/mapsight/blob/main/packages/vector-style-compiler/docs/IDE_SUPPORT.md)
for implementation notes.

#### JetBrains manual fallback

Web Types should be preferred. If a JetBrains IDE does not discover the package
metadata, go to `Settings -> Editor -> Inspections`, search for `Unknown CSS
property`, and add the following string under `Options -> Custom CSS Properties`:

<code>

<!-- CUSTOM_CSS_PROPERTIES_LIST: -->

circle-fill-color,circle-radius,circle-stroke-color,circle-stroke-width,extrusion-height,fill-color,fill-minOpacity,geometry,icon-anchorX,icon-anchorY,icon-offsetX,icon-offsetY,icon-opacity,icon-scale,icon-sizeX,icon-sizeY,icon-snapToPixel,icon-src,image-type,regularShape-angle,regularShape-fill-color,regularShape-points,regularShape-radius,regularShape-radius2,regularShape-rotation,regularShape-stroke-color,regularShape-stroke-width,stroke-color,stroke-lineDash,stroke-minOpacity,stroke-widthOffset,text-fill-color,text-font,text-offsetX,text-offsetY,text-placement,text-stroke-color,text-stroke-width,text-text,text-textAlign,text-textBaseline,zIndex<!-- :CUSTOM_CSS_PROPERTIES_LIST -->
</code>

### Custom CSS properties

<!-- CUSTOM_CSS_PROPERTIES_DOCS: -->

#### circle-fill-color

Description: Fill color for circle point symbols. Accepts OpenLayers color values such as CSS color strings, RGBA arrays, gradients, patterns, or null.

Since version: v0.0.0

#### circle-radius

Description: Radius in pixels for circle point symbols. OpenLayers requires a radius to render a Circle image style.

Since version: v0.0.0

#### circle-stroke-color

Description: Stroke color for the outline of circle point symbols. Accepts OpenLayers stroke color values.

Since version: v0.0.0

#### circle-stroke-width

Description: Stroke width in pixels for the outline of circle point symbols.

Since version: v0.0.0

#### extrusion-height

Description: Height in map units for the extrusion geometry derivations (extrusionRoof, extrusionLitWalls, extrusionShadedWalls): the roof is drawn this far north of the footprint. 0 draws the footprint flat without walls.

Since version: v13.1.0

#### fill-color

Description: Fill color for polygon interiors. Accepts OpenLayers color values such as CSS color strings, RGBA arrays, gradients, patterns, or null.

Since version: v0.0.0

#### fill-minOpacity

Description: Lower bound for the effective fill alpha from 0 to 1, applied after fill-opacity. Keeps the color's RGB channels, so it can reveal a transparent fill. Has no effect without a fill color.

Since version: v13.3.0

#### geometry

Description: Draws this style group on a geometry derived from the feature's: vertices, firstVertex, lastVertex, segmentStarts, segmentEnds (and their intermediate variants) as points, or extrusionRoof, extrusionLitWalls and extrusionShadedWalls for pseudo-3D blocks of polygons (see extrusion-height).

Since version: v0.0.0

#### icon-anchorX

Description: Horizontal icon anchor. The anchor defaults to the icon center; numeric Mapsight values are passed to OpenLayers icon anchor handling.

Since version: v0.0.0

#### icon-anchorY

Description: Vertical icon anchor. The anchor defaults to the icon center; numeric Mapsight values are passed to OpenLayers icon anchor handling.

Since version: v0.0.0

#### icon-offsetX

Description: Horizontal sprite offset in pixels. Used with icon size to select a sub-rectangle from the source image.

Since version: v0.0.0

#### icon-offsetY

Description: Vertical sprite offset in pixels. Used with icon size to select a sub-rectangle from the source image.

Since version: v0.0.0

#### icon-opacity

Description: Icon opacity from 0 to 1.

Since version: v0.0.0

#### icon-scale

Description: Icon scale factor. OpenLayers accepts a single number or a two-dimensional scale; do not combine absolute icon width/height with scale.

Since version: v0.0.0

#### icon-sizeX

Description: Width in pixels of the icon image or sprite sub-rectangle selected from the source image.

Since version: v0.0.0

#### icon-sizeY

Description: Height in pixels of the icon image or sprite sub-rectangle selected from the source image.

Since version: v0.0.0

#### icon-snapToPixel

Description: Legacy Mapsight option parsed as a boolean for icon pixel alignment. Ignored by OpenLayers 10.

Since version: v0.0.0

NOTE: Deprecated: Removed in OpenLayers 10; kept only for legacy stylesheets.

#### icon-src

Description: Image URL used for icon point symbols. OpenLayers requires a source image or loaded image to render an Icon style.

Since version: v0.0.0

#### image-type

Description: Mapsight image symbolizer selector. Use it to choose the OpenLayers image style kind (circle, icon, regularShape, or none) for point rendering.

Since version: v0.0.0

#### regularShape-angle

Description: Shape angle in radians for regularShape point symbols (0 places one point facing up).

Since version: v0.0.0

#### regularShape-fill-color

Description: Fill color for regularShape point symbols. Accepts OpenLayers color values such as CSS color strings, RGBA arrays, gradients, patterns, or null.

Since version: v0.0.0

#### regularShape-points

Description: Number of points (sides for regular polygons, or star vertices when paired with regularShape-radius2) for regularShape point symbols.

Since version: v0.0.0

#### regularShape-radius

Description: Outer radius in pixels for regularShape point symbols.

Since version: v0.0.0

#### regularShape-radius2

Description: Inner (second) radius in pixels to draw stars or crosses with regularShape point symbols.

Since version: v0.0.0

#### regularShape-rotation

Description: Clockwise rotation in radians for regularShape point symbols.

Since version: v0.0.0

#### regularShape-stroke-color

Description: Stroke color for the outline of regularShape point symbols. Accepts OpenLayers stroke color values.

Since version: v0.0.0

#### regularShape-stroke-width

Description: Stroke width in pixels for the outline of regularShape point symbols.

Since version: v0.0.0

#### stroke-color

Description: Stroke color for line strings and polygon boundaries. Accepts OpenLayers color, gradient, or pattern values.

Since version: v0.0.0

#### stroke-lineDash

Description: Line dash pattern for strokes: an array of numbers specifying alternating drawn segment and gap lengths.

Since version: v0.0.0

#### stroke-minOpacity

Description: Lower bound for the effective stroke alpha from 0 to 1, applied after stroke-opacity. Keeps the color's RGB channels. Has no effect without a stroke color.

Since version: v13.3.0

#### stroke-widthOffset

Description: Pixels added to the resolved stroke width (1 when no width is set), for example to widen a data-driven width on hover or selection. The result is never negative.

Since version: v13.3.0

#### text-fill-color

Description: Fill color for label text. OpenLayers uses a dark default fill (#333) when no text fill is provided; use null for no fill.

Since version: v0.0.0

#### text-font

Description: CSS font string for labels, as accepted by CanvasRenderingContext2D.font. OpenLayers defaults to '10px sans-serif'.

Since version: v0.0.0

#### text-offsetX

Description: Horizontal label offset in pixels. OpenLayers defaults to 0.

Since version: v0.0.0

#### text-offsetY

Description: Vertical label offset in pixels. OpenLayers defaults to 0.

Since version: v0.0.0

#### text-placement

Description: Label placement mode. Use 'point' for point placement or 'line' to render text along line geometry.

Since version: v0.0.0

#### text-stroke-color

Description: Stroke color for label outlines. Useful for improving text contrast over map content.

Since version: v0.0.0

#### text-stroke-width

Description: Stroke width in pixels for label outlines.

Since version: v0.0.0

#### text-text

Description: Label text content. OpenLayers accepts plain strings with line breaks or rich text arrays; Mapsight values can also be dynamic via attr(...).

Since version: v0.0.0

#### text-textAlign

Description: Horizontal label alignment. OpenLayers supports 'left', 'right', 'center', 'end', and 'start'.

Since version: v0.0.0

#### text-textBaseline

Description: Vertical label baseline. OpenLayers supports 'bottom', 'top', 'middle', 'alphabetic', 'hanging', and 'ideographic'.

Since version: v0.0.0

#### zIndex

Description: Z index for this style. OpenLayers uses it to order style rendering; higher values draw above lower values.

Since version: v0.0.0

<!-- :CUSTOM_CSS_PROPERTIES_DOCS -->

## Benchmarking

- `pnpm bench`
    - Runs the canonical workload simulation benchmark across `nodejs`, `chromium`, `firefox`, and `webkit` via headless
      Playwright.
    - Includes memory output for all engines (`nodejs` heap usage; browser memory via OS RSS sampling on the Playwright
      browser process using `pidusage`).
    - Browser RSS is process-level memory (not JS-heap-only), so use it for trend/comparison signals.
    - For stronger GC signal in Node, run with exposed GC:
        - `NODE_OPTIONS=--expose-gc pnpm bench`
    - You can increase run length / repeat count for more stable memory trends:
        - `BENCH_WORKLOAD_ROUNDS=30 BENCH_WORKLOAD_TICKS=500 pnpm bench`
