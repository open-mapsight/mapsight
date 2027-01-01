# Embed markup

## The four parts

```html
<link rel="stylesheet" href="/mapsight/plan/assets/mapsight.css" />

<div id="mapsight-embed-1"></div>
<script type="application/json" data-mapsight-embed>
	{"containerId": "mapsight-embed-1", "preset": "simpleMap", "config": {}}
</script>
<script type="module" src="/mapsight/plan/assets/boot.js"></script>
```

| Part       | How often     | Rules                                                                                                     |
| ---------- | ------------- | --------------------------------------------------------------------------------------------------------- |
| Container  | Once per map  | An empty element with an id that occurs once on the page                                                  |
| Data block | Once per map  | JSON with the id of the container, the name of the map in `boot.js` (`preset`) and its options (`config`) |
| boot.js    | Once per page | A module without `async`. It starts all data blocks                                                       |
| Stylesheet | Once per page | `boot.js` does not add it                                                                                 |

Browsers do not decode HTML entities in scripts, so print the JSON as it is and only escape `<`. In PHP:

```php
json_encode($data, JSON_THROW_ON_ERROR | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG)
```

The PHP library [open-mapsight/embed](https://github.com/open-mapsight/embed) prints all four parts if `EmbedRequest` gets `inlineScript: false`. Versions without this parameter only know the [inline script](#inline-script).

Put the markup into a template or a plugin. Text fields for editors often remove `<script>` and `data-` attributes or replace the quotes.

## If the build has no boot.js

Look for the file next to `mapsight.css`. No package contains it, because every build has its own maps. In a build that is based on [mapsight-host-starter](https://github.com/open-mapsight/mapsight/tree/main/starters/mapsight-host-starter), add three things:

1. `entries/embed.ts` also exports `mountEmbed`. Keep the default export, because the build refers to it.

    ```ts
    export function mountEmbed(
    	containerId: string,
    	options: Parameters<typeof browserEmbed>[1],
    ): void {
    	const container = document.getElementById(containerId);
    	if (!container) {
    		throw new Error(`Map container "${containerId}" not found`);
    	}
    	browserEmbed(container, options);
    }
    ```

2. `entries/boot.ts` starts the data blocks:

    ```ts
    import {simpleMap} from "../src/presets/simpleMap.ts";
    import {mountEmbed} from "./embed.ts";

    /** Only these maps can start. */
    const presets = new Map([["simpleMap", simpleMap]]);

    const blocks = document.querySelectorAll(
    	'script[type="application/json"][data-mapsight-embed]',
    );

    for (const block of blocks) {
    	try {
    		const {containerId, preset, config} = JSON.parse(
    			block.textContent ?? "",
    		);
    		const createEmbed = presets.get(preset);
    		if (!createEmbed) {
    			throw new Error(`Unknown preset "${preset}"`);
    		}
    		mountEmbed(containerId, createEmbed(config));
    		block.removeAttribute("data-mapsight-embed");
    	} catch (error) {
    		// One broken map must not stop the other maps on the page.
    		console.error("The map could not start", error);
    	}
    }
    ```

3. `boot: "entries/boot.ts"` in `HOST_EMBED_TYPE_ENTRIES` in `vite.config.mts`.

## Inline script

Use it if you cannot change the build. It replaces the data block and `boot.js`:

```html
<link rel="stylesheet" href="/mapsight/plan/assets/mapsight.css" />

<div id="mapsight-embed-1"></div>
<script type="module" nonce="…">
	import {mountEmbed} from "/mapsight/plan/assets/embed.js";
	import {simpleMap} from "/mapsight/plan/assets/simpleMap.js";

	mountEmbed("mapsight-embed-1", simpleMap({}));
</script>
```

Without `mountEmbed`, a build has the function `browserEmbed(element, …)` as the default export of `embed.js`. It does the same, but takes the element instead of its id.

A strict policy only allows an inline script with a [nonce](content-security-policy.md#nonces-and-hashes), and then shared caches must not store the page.

## Caching

| Files                                                | Cache-Control                                                           |
| ---------------------------------------------------- | ----------------------------------------------------------------------- |
| `boot.js`, `embed.js`, `{preset}.js`, `mapsight.css` | `no-cache`, because the name stays when a new build changes the content |
| Files with a hash in their name                      | `public, max-age=31536000, immutable`                                   |

## Messages in the browser console

| Message                                                   | Cause                                                   |
| --------------------------------------------------------- | ------------------------------------------------------- |
| `The map could not start` … `Unknown preset "…"`          | `boot.ts` does not know the map                         |
| `The map could not start` … `Map container "…" not found` | The id in the data block does not belong to any element |
| `The map could not start` … `SyntaxError`                 | The data block is not valid JSON                        |
| `does not provide an export named 'default'`              | `entries/embed.ts` has lost its default export          |
| `Unexpected token 'export'`                               | `type="module"` is missing                              |
