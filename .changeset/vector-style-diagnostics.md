---
"@mapsight/vector-style-compiler": minor
---

Add an opt-in diagnostics mode for debugging vector styles

`compile(css, {diagnostics: true, sourceMap})` records the source range of every compiled rule and declaration (mapped to SCSS through Sass source maps), annotates the generated declaration program with comment lines naming the rule and source line of each branch and assignment, and exports `mapsightStyleDiagnostics` from the generated module. Structured diagnostics with source ranges (`onDiagnostic`) report invisible point styles without `image-type` and pseudo-class states that throw at runtime. `analyzeMapsightVectorStyle()` returns the same data without generating code, and the browser-safe `explainFeatureStyle(feature, state, compiledRules)` explains which selectors matched, which declarations won or were overridden, and which warnings apply to a feature. The CLI gains `--diagnostics`, and `@mapsight/vector-style-compiler/sass` exposes the Sass setup it uses (`compileScssFile`, and `compileScssString` with an optional `importRoot` that confines imports to one directory). Without the option the output is unchanged.
