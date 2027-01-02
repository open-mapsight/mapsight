# TYPO3 and GSB 11 integration

Choose the map’s heading level for the place where the content element sits: with `future.v8_automaticHeadings: true`,
use `headings.baseLevel: 3` below an element header (`h2`), or `2` directly below the page `h1`. See
[Heading hierarchy](../../packages/ui/docs/HEADINGS.md#cms-embeds).

How to embed Mapsight in **TYPO3** (13 LTS, 14 LTS, with adaptation notes for 12 LTS ELTS) and in the **Government Site
Builder 11** (GSB 11, built on TYPO3 13.4). Editors pick a map topic in a content element, and the page loads one shared
Mapsight build from your own server. Read [CMS_PHP.md](CMS_PHP.md) first: it covers the Vite lib build, deploy layout,
and cache-header split. This guide adds what is specific to TYPO3 and GSB 11.

> **Status note:** The PHP and TYPO3 snippets follow TYPO3 13.4, TYPO3 14.3, GSB 11.3.x, and the PHP library
> [`mapsight/embed`](https://github.com/open-mapsight/embed). Strict-CSP data-block mode (`inlineScript: false`) and
> `modulepreload` nonces are on `open-mapsight/embed` `main` targeting `0.4.0` (the latest tagged Packagist release is
> `0.3.3`). Validate the GSB 11 integration against your target GSB instance before going live.

> **Example names:** `Vendor\MapEmbed`, `map_embed`, `cityMap`, `/mapsight-assets/`, and `/tiles/osm/` are examples.
> Your project chooses its own identifiers. Using "Mapsight" as part of a product or extension name requires permission;
> see the [trademark policy](../TRADEMARK.md).

---

## Supported versions

| Target       | Reference release   | Maintenance status                     | PHP          |
| ------------ | ------------------- | -------------------------------------- | ------------ |
| TYPO3 13 LTS | 13.4                | Free maintenance until 2027-12-31      | 8.2–8.5      |
| TYPO3 14 LTS | 14.3                | Free maintenance until 2029-06-30      | 8.2–8.5      |
| GSB 11       | 11.3.x (TYPO3 13.4) | Follows GSB 11 release schedule        | 8.3 or later |
| TYPO3 12 LTS | 12.4                | Paid ELTS since May 2026 (notes below) | 8.2–8.4      |

- **Primary code samples** target TYPO3 13.4 and 14.3 (Site Sets and `ExtensionManagementUtility::addRecordType()`).
- **TYPO3 12 LTS (ELTS)** works with the same `mapsight/embed` library, `AssetCollector`, and `ConsumableNonce` CSP API;
  see [TYPO3 12 LTS adjustments](#typo3-12-lts-elts-adjustments) for TCA and TypoScript registration.
- **`mapsight/embed` `^0.4`** provides `inlineScript: false` (`RenderedEmbed::$dataBlockHtml`) and `scriptNonce` on
  `modulepreload` links.

---

## When to use this pattern

- Editors place maps through a TYPO3 content element without touching raw HTML
- Several topics (for example parking, roadworks, or cool places) share one Mapsight build
- The site enforces a strict Content Security Policy (or plans to)
- Pages containing a map must stay cacheable in TYPO3 and in reverse proxies / browsers

For a single map on a site without a strict Content Security Policy, the snippet from [CMS_PHP.md](CMS_PHP.md) in a
restricted HTML element is sufficient.

**On GSB 11, check the built-in map first.** The extension
[`gsb_places`](https://gitlab.opencode.de/bmi/government-site-builder-11/extensions/gsb_places) displays places from
the TYPO3 backend on a map. Adding a Mapsight build pays off when you need a filterable list synchronized with the map,
custom vector styles, or external GeoJSON / OGC data sources.

---

## Two ways to start the map

`mapsight/embed` renders the map container (`<div id="…" class="mapsight-embed">`) and, by default, an inline ES module
script that calls `mountEmbed()`. Inline scripts conflict with strict Content Security Policies and disable shared HTTP
caching when paired with per-request nonces. This guide therefore recommends moving the boot code into a static file of
your host build (`boot.js`) and emitting only a JSON data block in the page HTML.

| Aspect                            | Start file `boot.js` (recommended)                                         | Inline `<script type="module">` with nonce                                            |
| --------------------------------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Markup in the page                | Container `<div>` + `<script type="application/json" data-mapsight-embed>` | Container `<div>` + inline `<script type="module" nonce="…">`                         |
| `mapsight/embed` option           | `inlineScript: false` (`$embed->containerHtml . $embed->dataBlockHtml`)    | `inlineScript: true` (default) + `scriptNonce:`                                       |
| Scripts under strict CSP          | Allowed via `script-src 'self'` without a nonce                            | Requires a per-request TYPO3 `ConsumableNonce`                                        |
| TYPO3 page cache                  | Cached normally                                                            | Cached, with TYPO3 substituting the nonce on each response                            |
| Browser and reverse-proxy caching | Cacheable                                                                  | Disabled: TYPO3 sends `Cache-Control: private, no-store` even with `sendCacheHeaders` |
| GSB 11 hash-based strict CSP      | Works with one directory rule in `csp.yaml`                                | Blocked: GSB removes nonces in hash-based mode                                        |

---

## Architecture

```mermaid
flowchart LR
	subgraph typo3 [TYPO3]
		site["Site configuration: topics + settings"]
		element["Content element: chosen topic + list link"]
		renderer["MapEmbedRenderer + mapsight/embed"]
	end
	subgraph files [Same web server]
		assets["/mapsight-assets/ – boot.js, chunks, CSS"]
		data["GeoJSON / OGC endpoints"]
		tiles["/tiles/ – tile-proxy"]
	end
	subgraph optional [Internal network only]
		sidecar["Optional @mapsight/ssr-sidecar"]
	end
	browser[Browser]
	site --> renderer
	element --> renderer
	renderer -. "optional POST /v1/render" .-> sidecar
	renderer -->|"container + JSON data block"| browser
	assets --> browser
	data --> browser
	tiles --> browser
```

---

## Core principles

### 1. Editors choose a topic key, not a URL

The content element stores a topic key such as `parking`. Feature URLs, presets, and options live in the site
configuration managed by integrators.

### 2. Data in the page, code in a file

The page renders the container and a JSON data block; JavaScript comes solely from `boot.js`. Because the browser does
not execute `type="application/json"`, the page needs no script nonce.

### 3. Only allowlisted presets can mount

`boot.js` resolves preset names from an explicit `Map`. It never dynamically imports a module path taken from the DOM.

### 4. Editor text never enters HTML-accepting map options

Several Mapsight options accept HTML: layer attributions, `legend`, `miniLegend`, `overrideListHtml`, `detailsUrl`
responses, and the feature properties `description`, `listInformation`, and `tooltip`. Populate them only from your
build, site configuration, or trusted data pipelines—never from unvalidated backend fields.

### 5. The page works without JavaScript

Every map content element links to a text page presenting the same places as an accessible list or table. Visitors rely
on it when they cannot use the visual map, when JavaScript fails, or when they prefer a list.

---

## Map build

Start from [`starters/mapsight-host-starter`](../../starters/mapsight-host-starter). Replace `simpleMap` with your
host preset (here `cityMap`), export `mountEmbed` from `entries/embed.ts`, and add `entries/boot.ts`.

### Runtime entry (`entries/embed.ts`)

No published npm package exports `mountEmbed`; your host build defines it on top of `@mapsight/ui/embed/browser`
(matching the [`mapsight/embed`](https://github.com/open-mapsight/embed) browser contract):

```ts
// entries/embed.ts
import "../src/scss/mapsight-host.scss";

import browserEmbed from "@mapsight/ui/embed/browser";

export function mountEmbed(
	containerId: string,
	options: Parameters<typeof browserEmbed>[1],
): void {
	const container = document.getElementById(containerId);
	if (!container) {
		throw new Error(`Map container "${containerId}" not found`);
	}

	// Automatically hydrates `data-dehydrated-state` when SSR markup is present.
	browserEmbed(container, options);
}

export default browserEmbed;
```

### Boot file (`entries/boot.ts`)

```ts
// entries/boot.ts
import {cityMap} from "../src/presets/cityMap.ts";
import {mountEmbed} from "./embed.ts";

/** Only these presets can start. */
const presets = new Map([["cityMap", cityMap]]);

type StartData = {
	containerId: string;
	preset: string;
	config?: Parameters<typeof cityMap>[0];
};

const blocks = document.querySelectorAll(
	'script[type="application/json"][data-mapsight-embed]',
);

for (const block of blocks) {
	try {
		const {containerId, preset, config} = JSON.parse(
			block.textContent ?? "",
		) as StartData;
		const createEmbed = presets.get(preset);
		if (!createEmbed) {
			throw new Error(`Unknown preset "${preset}"`);
		}

		mountEmbed(containerId, createEmbed(config));
		block.removeAttribute("data-mapsight-embed");
	} catch (error) {
		// One broken placement must not block other maps on the same page.
		console.error("The map could not start", error);
	}
}
```

Register `boot` in `vite.config.mts` so Vite writes the stable wrapper `boot.js` backed by content-hashed chunks:

```ts
const HOST_EMBED_TYPE_ENTRIES = {
	boot: "entries/boot.ts",
	// Keep individual preset entries if any page uses the inline-script fallback:
	// cityMap: "entries/cityMap.ts",
} as const;
```

Copy `dist/mapsight-assets/` to `public/mapsight-assets/` of your TYPO3 installation, **including the generated hidden
`.htaccess`** (see [Caching and share links](#caching-and-share-links)). Do not deploy the build into Composer-managed
`public/_assets/`.

### Note on custom element wrappers (`<mapsight-embed>`)

Mapsight’s embed runtime and SSR sidecar mount into a standard `<div id="…" class="mapsight-embed">` container so
server-rendered markup (`data-dehydrated-state`) hydrates cleanly without Shadow DOM style-boundary issues. If your
TYPO3 frontend conventions prefer a custom element tag such as `<mapsight-embed>` in Fluid templates, keep it as a thin
light-DOM wrapper (for example rendering the inner `<div id="…" class="mapsight-embed">` or forwarding its container
and JSON block to the same allowlisted `mountEmbed()` function in `boot.js`). Avoid Shadow DOM encapsulation unless
your host build explicitly injects Mapsight stylesheets inside the shadow root, and never accept arbitrary module URLs
from element attributes.

---

## Topics and site settings

Define topics per TYPO3 site in `config/sites/<site>/config.yaml`:

```yaml
# config/sites/<site>/config.yaml
mapEmbed:
    topics:
        parking:
            label: Parking
            preset: cityMap
            config:
                featureSourceUrl: /fileadmin/maps/parking.geojson
        coolplaces:
            label: Cool places
            preset: cityMap
            config:
                featureSourceUrl: /fileadmin/maps/cool-places.geojson
```

Two site settings apply to all topics of a site:

| Setting               | Default                      | Purpose                                                             |
| --------------------- | ---------------------------- | ------------------------------------------------------------------- |
| `mapEmbed.assetBase`  | `/mapsight-assets`           | Same-origin path to the map build, without trailing slash           |
| `mapEmbed.basemapUrl` | `/tiles/osm/{z}/{x}/{y}.png` | Same-origin tile URL template; see [Tiles](#tiles-data-and-privacy) |

Everything inside `config` is serialized into the HTML page source. Never place secrets, API keys, or internal-only URLs
in `config`.

---

## PHP classes

Three small classes connect TYPO3 to `mapsight/embed`.

```yaml
# Configuration/Services.yaml
services:
    _defaults:
        autowire: true
        autoconfigure: true
        public: false

    Vendor\MapEmbed\:
        resource: "../Classes/*"

    OpenMapsight\Embed\Renderer:
        arguments:
            $ssr: null
```

### Site topics provider

Reads configured topics for the current site and populates the backend select field:

```php
<?php

declare(strict_types=1);

namespace Vendor\MapEmbed\Embed;

use TYPO3\CMS\Core\Site\Entity\Site;

final class MapTopics
{
    /** Keep aligned with the allowlist in entries/boot.ts. */
    private const PRESETS = ['cityMap'];

    /**
     * @return array<string, array{label: string, preset: string, config: array<string, mixed>}>
     */
    public function forSite(mixed $site): array
    {
        $configured = $site instanceof Site ? ($site->getConfiguration()['mapEmbed']['topics'] ?? []) : [];
        if (!is_array($configured)) {
            return [];
        }

        $topics = [];
        foreach ($configured as $key => $topic) {
            if (!is_array($topic) || !in_array($topic['preset'] ?? null, self::PRESETS, true)) {
                continue;
            }
            $topics[$key] = [
                'label' => (string)($topic['label'] ?? $key),
                'preset' => $topic['preset'],
                'config' => is_array($topic['config'] ?? null) ? $topic['config'] : [],
            ];
        }

        return $topics;
    }

    /** Populates tt_content.tx_mapembed_topic in the TYPO3 backend. */
    public function addItems(array &$parameters): void
    {
        foreach ($this->forSite($parameters['site'] ?? null) as $key => $topic) {
            $parameters['items'][] = ['label' => $topic['label'], 'value' => $key];
        }
    }
}
```

### Map embed renderer

Uses `mapsight/embed` with `inlineScript: false` to emit the container and escaped JSON data block, and registers the
stylesheet and `boot.js` through TYPO3’s `AssetCollector`:

```php
<?php

declare(strict_types=1);

namespace Vendor\MapEmbed\Embed;

use OpenMapsight\Embed\EmbedRequest;
use OpenMapsight\Embed\Renderer;
use Psr\Http\Message\ServerRequestInterface;
use TYPO3\CMS\Core\Information\Typo3Version;
use TYPO3\CMS\Core\Page\AssetCollector;
use TYPO3\CMS\Core\Site\Entity\Site;
use TYPO3\CMS\Core\Site\Entity\SiteLanguage;

final readonly class MapEmbedRenderer
{
    public function __construct(
        private MapTopics $topics,
        private Renderer $renderer,
        private AssetCollector $assetCollector,
    ) {}

    public function render(ServerRequestInterface $request, string $topicKey, string $containerId): string
    {
        $site = $request->getAttribute('site');
        $topic = $this->topics->forSite($site)[$topicKey] ?? null;
        if (!$site instanceof Site || $topic === null) {
            return '';
        }

        $settings = $site->getSettings();
        $assetBase = rtrim((string)$settings->get('mapEmbed.assetBase', '/mapsight-assets'), '/');
        $language = $request->getAttribute('language');
        $lang = $language instanceof SiteLanguage ? $language->getLocale()->getLanguageCode() : 'de';

        $config = [
            ...$topic['config'],
            'imagesUrl' => $assetBase . '/img/',
            'basemapUrl' => (string)$settings->get('mapEmbed.basemapUrl', '/tiles/osm/{z}/{x}/{y}.png'),
            'lang' => $lang,
        ];

        $embed = $this->renderer->render(new EmbedRequest(
            preset: $topic['preset'],
            containerId: $containerId,
            config: $config,
            assetBase: $assetBase,
            containerClassName: 'mapsight-embed',
            locale: $lang,
            inlineScript: false,
        ));
        $this->addAssets($assetBase);

        return $embed->containerHtml . $embed->dataBlockHtml;
    }

    private function addAssets(string $assetBase): void
    {
        // Assets live outside TYPO3 extensions. TYPO3 12/13 and 14 mark external-to-extension URIs differently.
        $isBelow14 = (new Typo3Version())->getMajorVersion() < 14;
        $prefix = $isBelow14 ? '' : 'URI:';
        $options = $isBelow14 ? ['external' => true] : [];

        // Empty `integrity` skips GSB 11 gsb-csp path hashing (see GSB 11 section); TYPO3 omits empty attributes.
        $this->assetCollector->addStyleSheet(
            'map-embed',
            $prefix . $assetBase . '/assets/mapsight.css',
            ['integrity' => ''],
            $options,
        );
        $this->assetCollector->addJavaScript(
            'map-embed',
            $prefix . $assetBase . '/assets/boot.js',
            ['type' => 'module', 'integrity' => ''],
            $options,
        );
    }
}
```

Multiple maps on one page work automatically: `AssetCollector` deduplicates both assets by key (`map-embed`), and
`boot.js` loops over every `data-mapsight-embed` block.

### Fluid ViewHelper

Exposes the renderer to Fluid templates as `<map:embed topic="…" id="…" />`:

```php
<?php

declare(strict_types=1);

namespace Vendor\MapEmbed\ViewHelpers;

use Psr\Http\Message\ServerRequestInterface;
use TYPO3Fluid\Fluid\Core\ViewHelper\AbstractViewHelper;
use Vendor\MapEmbed\Embed\MapEmbedRenderer;

final class EmbedViewHelper extends AbstractViewHelper
{
    protected $escapeOutput = false;

    public function __construct(private readonly MapEmbedRenderer $renderer) {}

    public function initializeArguments(): void
    {
        $this->registerArgument('topic', 'string', 'Key of a topic in the site configuration', true);
        $this->registerArgument('id', 'string', 'Container id, unique on the page', true);
    }

    public function render(): string
    {
        return $this->renderer->render(
            $this->renderingContext->getAttribute(ServerRequestInterface::class),
            (string)$this->arguments['topic'],
            (string)$this->arguments['id'],
        );
    }
}
```

---

## Content element

Register **either** a classic content element **or** a Content Block. Both share the same two TCA columns and Fluid
ViewHelper.

### TCA fields

```php
<?php
// Configuration/TCA/Overrides/tt_content.php

declare(strict_types=1);

use TYPO3\CMS\Core\Schema\Struct\SelectItem;
use TYPO3\CMS\Core\Utility\ExtensionManagementUtility;
use Vendor\MapEmbed\Embed\MapTopics;

defined('TYPO3') or die();

$labels = 'LLL:EXT:map_embed/Resources/Private/Language/locallang_db.xlf:';

ExtensionManagementUtility::addTCAcolumns('tt_content', [
    'tx_mapembed_topic' => [
        'label' => $labels . 'topic',
        'config' => [
            'type' => 'select',
            'renderType' => 'selectSingle',
            'items' => [],
            'itemsProcFunc' => MapTopics::class . '->addItems',
            'dbFieldLength' => 64,
        ],
    ],
    'tx_mapembed_list_page' => [
        'label' => $labels . 'list_page',
        'description' => $labels . 'list_page.description',
        'config' => [
            'type' => 'link',
            'allowedTypes' => ['page'],
            'required' => true,
        ],
    ],
]);

// Omit this call if you register the element via Content Blocks below.
ExtensionManagementUtility::addRecordType(
    new SelectItem(
        type: 'select',
        label: $labels . 'map',
        value: 'mapembed_map',
        icon: 'map-embed',
        group: 'default',
        description: $labels . 'map.description',
    ),
    '--palette--;;headers, tx_mapembed_topic, tx_mapembed_list_page',
    [],
    'after:textmedia',
);
```

TYPO3 13+ derives both database columns automatically from TCA (no `ext_tables.sql` needed).

### Variant A: classic content element (Fluid Styled Content)

```typoscript
# Configuration/Sets/MapEmbed/setup.typoscript
lib.contentElement.templateRootPaths.50 = EXT:map_embed/Resources/Private/Templates/ContentElements/

tt_content.mapembed_map =< lib.contentElement
tt_content.mapembed_map.templateName = MapEmbed
```

```html
<!-- Resources/Private/Templates/ContentElements/MapEmbed.html -->
<html
	data-namespace-typo3-fluid="true"
	xmlns:f="http://typo3.org/ns/TYPO3/CMS/Fluid/ViewHelpers"
	xmlns:map="http://typo3.org/ns/Vendor/MapEmbed/ViewHelpers"
>
	<f:layout name="Default" />
	<f:section name="Main">
		<p>
			<f:link.typolink parameter="{data.tx_mapembed_list_page}">
				<f:translate
					key="LLL:EXT:map_embed/Resources/Private/Language/locallang.xlf:list_link"
				/>
			</f:link.typolink>
		</p>
		<map:embed topic="{data.tx_mapembed_topic}" id="map-embed-{data.uid}" />
	</f:section>
</html>
```

Place the text-alternative link before the map so keyboard and screen-reader users reach it first, with self-contained
link text such as "All places as a list".

### Variant B: Content Block

With [Content Blocks](https://docs.typo3.org/p/friendsoftypo3/content-blocks/main/en-us/) you can omit TypoScript and
`addRecordType()`, reusing the two TCA columns above:

```yaml
# ContentBlocks/ContentElements/map/config.yaml
name: vendor/map
typeName: mapembed_map
fields:
    - identifier: header
      useExistingField: true
    - identifier: tx_mapembed_topic
      useExistingField: true
    - identifier: tx_mapembed_list_page
      useExistingField: true
```

In the Content Block template (`templates/frontend.html` in Content Blocks 1.x for TYPO3 13;
`templates/frontend.fluid.html` in 2.x for TYPO3 14), read the raw topic key from `rawRecord`:

```html
<map:embed
	topic="{data.rawRecord.tx_mapembed_topic}"
	id="map-embed-{data.uid}"
/>
```

### TYPO3 12 LTS (ELTS) adjustments

If you integrate into an existing TYPO3 12.4 ELTS installation:

- **Record type registration:** TYPO3 12 has no `addRecordType()`. Use
  `ExtensionManagementUtility::addTcaSelectItem('tt_content', 'CType', ['label' => ..., 'value' => 'mapembed_map', 'icon' => 'map-embed', 'group' => 'default'], 'textmedia', 'after')`,
  define `$GLOBALS['TCA']['tt_content']['types']['mapembed_map']['showitem']`, and declare `tx_mapembed_topic` and
  `tx_mapembed_list_page` in `ext_tables.sql`.
- **Site settings:** TYPO3 12 has no Site Sets (`Configuration/Sets/`). Register TypoScript via
  `ExtensionManagementUtility::addStaticFile()` and read `assetBase` and `basemapUrl` from
  `$site->getConfiguration()['mapEmbed']` or TypoScript constants.
- **AssetCollector & CSP:** `['external' => true]`, `config/sites/<site>/csp.yaml`, and `ConsumableNonce` work the same
  way in TYPO3 12.4 as in TYPO3 13.4.

---

## Content Security Policy

TYPO3 sends no frontend CSP until you enable it in `config/sites/<site>/csp.yaml`. TYPO3’s
[default frontend policy](https://docs.typo3.org/permalink/t3coreapi:content-security-policy@14.3) already permits
`'self'` for scripts, styles, fonts, and connections, and `'self' data:` for `img-src`.

When map assets, tiles, and GeoJSON all come from your own origin and you use `boot.js` (`inlineScript: false`), **no
additional CSP mutation is required for standard map rendering**:

| Map resource                                              | Directive               | TYPO3 default  | What to add                                                                           |
| --------------------------------------------------------- | ----------------------- | -------------- | ------------------------------------------------------------------------------------- |
| `boot.js` and content-hashed chunks                       | `script-src`            | `'self'`       | Nothing                                                                               |
| `mapsight.css`                                            | `style-src`             | `'self'`       | Nothing                                                                               |
| Same-origin icons, sprites, and raster tiles              | `img-src`               | `'self' data:` | Nothing                                                                               |
| Drawn marker symbols (`@mapsight/traffic-style` > 5.10.2) | `img-src`               | `'self' data:` | Nothing (loaded via `data:` URLs; see note below for older versions)                  |
| Tiles or images from another host                         | `img-src`               | Blocked        | That host                                                                             |
| GeoJSON, OGC, or search APIs from another host            | `connect-src`           | Blocked        | That host                                                                             |
| Self-hosted vector-style web fonts                        | `style-src`, `font-src` | `'self'`       | Nothing; see [Vector styles and web fonts](TILE_PROXY.md#vector-styles-and-web-fonts) |
| Custom `tileLoadFunction` creating `blob:` images         | `img-src`               | Blocked        | `blob:`                                                                               |
| OpenLayers `WebGLVectorLayer` or `RasterSource`           | `worker-src`            | `'self'`       | `blob:`                                                                               |
| `@mapsight/maplibre` with same-origin worker file         | `worker-src`            | `'self'`       | Nothing (add `blob:` and that host only if the worker is cross-origin)                |

- **Older `@mapsight/traffic-style` (`<= 5.10.2`):** earlier versions rasterized symbols such as `museum` through
  `blob:` URLs, causing markers to vanish under TYPO3’s default `img-src` while the feature list still showed entries.
  Upgrade `@mapsight/traffic-style` to a release containing the `data:` URL fix rather than relaxing `img-src` to
  `blob:`. See [CMS_PHP.md § Content Security Policy](CMS_PHP.md#content-security-policy).
- **The JSON data block (`<script type="application/json">`) needs no CSP rule:** browsers treat it as inert data.

Start in `report` mode, review TYPO3’s backend CSP Reports module, and switch to `enforce` once clean:

```yaml
# config/sites/<site>/csp.yaml
report:
    inheritDefault: true
    mutations:
        # Only if tiles are served from a separate origin:
        - mode: extend
          directive: img-src
          sources:
              - "https://tiles.example.org"
```

**Two harmless violation reports in report-only mode:** as documented in
[CMS_PHP.md](CMS_PHP.md#content-security-policy), Zod runs a one-time `eval` capability check (`script-src`), and React
Aria inserts a tiny `<style>` element when a menu opens (`style-src-elem`). The map functions normally when both are
blocked; do not add `'unsafe-eval'` or `'unsafe-inline'`.

### Inline start script with TYPO3 `ConsumableNonce`

If you cannot add `boot.js` to your host build, render the default inline module script from `mapsight/embed` and pass
TYPO3’s per-request nonce:

```php
use OpenMapsight\Embed\EmbedRequest;
use TYPO3\CMS\Core\Security\ContentSecurityPolicy\ConsumableNonce;
use TYPO3\CMS\Core\Security\ContentSecurityPolicy\Directive;

$nonce = $request->getAttribute('nonce');

$embed = $this->renderer->render(new EmbedRequest(
    preset: $topic['preset'],
    containerId: $containerId,
    config: $config,
    assetBase: $assetBase,
    containerClassName: 'mapsight-embed',
    scriptNonce: $nonce instanceof ConsumableNonce
        ? $nonce->consumeInline(Directive::ScriptSrcElem)
        : null,
));

return $embed->html;
```

Notes for inline-script mode:

- Register each preset as its own Vite entry (`cityMap: "entries/cityMap.ts"`) and export `mountEmbed` from
  `entries/embed.ts`.
- `mapsight/embed` `^0.4` stamps `scriptNonce` onto both the inline `<script type="module">` tag and the
  `<link rel="modulepreload">` links so nonce-only script policies accept them.
- Consuming a nonce causes TYPO3 to send `Cache-Control: private, no-store`, disabling browser and reverse-proxy page
  caching.

---

## GSB 11

The GSB 11 extension
[`gsb-csp`](https://gitlab.opencode.de/bmi/government-site-builder-11/extensions/gsb-csp) introduces two behaviors
that affect non-extension map assets (verify both on your target GSB 11 instance before rollout):

**1. Subresource Integrity (`integrity`) attributes on external-to-extension paths.** `gsb-csp` automatically adds an
`integrity` attribute to scripts and stylesheets registered in `AssetCollector`. For paths outside extensions—such as
`/mapsight-assets/assets/boot.js` and `/mapsight-assets/assets/mapsight.css`—versions such as `2.2.3` hash the path
string instead of the file bytes, causing browsers to reject the resource. Passing `['integrity' => '']` in
`MapEmbedRenderer::addAssets()` makes `gsb-csp` skip hashing the asset while TYPO3 omits the empty attribute from HTML.

**2. Hash-based strict CSP (`GSB11_OPTION_4119_INTEGRITY_BASED_CSP_HASHES`).** When enabled, GSB 11 strips nonces and
permits scripts only by hash or under `/_assets/`. Use `inlineScript: false` (`boot.js`) and allow your
`/mapsight-assets/` directory in `script-src` and `script-src-elem`:

```yaml
# config/sites/<site>/csp.yaml
enforce:
    inheritDefault: true
    mutations:
        - mode: extend
          directive: script-src
          sources:
              - "https://www.example.org/mapsight-assets/"
        - mode: extend
          directive: script-src-elem
          sources:
              - "https://www.example.org/mapsight-assets/"
```

Because these rules trust every script under `/mapsight-assets/`, restrict write access on that directory exclusively to
your deployment pipeline. GSB 11’s policy already permits `data:` in `img-src`, so current `@mapsight/traffic-style`
releases need no `blob:` exception.

**Federal hosting (ITZBund):** managed GSB 11 environments accept only reviewed and approved extensions. Clear the
extension packaging and asset deployment path with your hosting provider early.

---

## Caching and share links

| Resource                      | Cache header                  | Reason                                                          |
| ----------------------------- | ----------------------------- | --------------------------------------------------------------- |
| TYPO3 page containing the map | Normal page cache             | HTML references only stable `boot.js` and `mapsight.css`        |
| `boot.js`, `mapsight.css`     | `no-cache`                    | Browsers revalidate after each map build deployment             |
| Hashed JS/CSS chunks          | `max-age=31536000, immutable` | Filename changes whenever content changes                       |
| Previous deployment’s chunks  | Retain during rollout         | Open browser tabs may lazy-load dialogs or menus after a deploy |

**Verify `boot.js` cache headers.** TYPO3’s default `.htaccess` caches all `.js` and `.css` files for one year, which
would trap returning visitors on stale builds. Keep the `.htaccess` generated inside `dist/mapsight-assets/` on Apache
(with `mod_headers`), or mirror its rules in nginx, and verify:

```bash
curl -sI https://www.example.org/mapsight-assets/assets/boot.js | grep -i cache-control
# Cache-Control: no-cache
```

**Share links (`?feature=…`, `?module=…`).** TYPO3 returns HTTP 404 when unknown query parameters appear on cached pages
without a valid `cHash`. Exclude Mapsight’s share parameters in `ext_localconf.php`:

```php
// ext_localconf.php
array_push(
    $GLOBALS['TYPO3_CONF_VARS']['FE']['cacheHash']['excludedParameters'],
    'feature',
    'module',
);
```

All visitors then receive the same cached page shell, and the browser map selects the requested feature client-side.
Map-view permalinks live in the URL fragment (`#…`) and require no TYPO3 `cHash` rule.

---

## Optional SSR sidecar integration

Mapsight works cleanly client-side without server-side rendering. Add the optional Node render service
([`@mapsight/ssr-sidecar`](../../packages/ssr-sidecar/README.md), currently beta) only when measurements show that
initial paint or rich place-link previews need it. Read [SSR_HYDRATION.md](SSR_HYDRATION.md) first.

In TYPO3, wire `OpenMapsight\Embed\SsrClient` into `Renderer` in `Configuration/Services.yaml` and follow five
production rules:

1. **Private network only:** bind the sidecar to loopback or an internal container network (`MAPSIGHT_SSR_URL`, e.g.
   `http://127.0.0.1:4123`); never expose `/v1/render`, `/v1/og`, or `/purge` on public ingress.
2. **TYPO3 Caching Framework for fragments:** implement `OpenMapsight\Embed\SsrResultCache` backed by a dedicated TYPO3
   cache (e.g. `mapsight_ssr`), translating TYPO3’s `false` cache miss into `null`.
3. **Shared-state circuit breaker (not in-process):** implement `OpenMapsight\Embed\SsrCircuitBreaker` backed by a
   **second** TYPO3 cache (`mapsight_ssr_state`). Do not use `ProcessSsrCircuitBreaker` under PHP-FPM—each request starts
   a fresh PHP process, so an in-memory breaker never trips. Keep the breaker in a separate cache from `mapsight_ssr` so
   `SsrResultCache::flush()` on data updates does not reset an open breaker.
4. **Coordinated purge on data publish:** when GeoJSON changes, call `SsrPublish::purge([$absoluteGeoJsonUrl])` and
   flush affected TYPO3 page caches only after `$result->sidecarPurged` is `true`.
5. **Fail-open & cache-safe share links:** `Renderer` automatically falls back to an empty `<div id="…">` plus data
   block when the sidecar times out or fails, so `boot.js` still renders the map. Pass `requestUrl` and `pageOrigin`
   for share-link metadata (`$embed->pageMeta` / `PageMetaTags`) only on uncached or parameter-varied responses—never
   store a single `?feature=…` SSR payload under a generic cached TYPO3 page key.

---

## Tiles, data and privacy

**Tiles.** The host starter points to the public OpenStreetMap tile server for local development only. For public
municipal websites, serve tiles from your own host via [tile-proxy](TILE_PROXY.md) or an official state/municipal WMS
so visitor IP addresses are not sent to third parties. Because TYPO3 routes unknown paths to `index.php`, handle
`/tiles/` in Apache/nginx before TYPO3’s front-controller rewrite and preserve required tile attributions.

**Data.** Every property inside a published GeoJSON file is public in the browser, even fields the UI hides. Publish
only public attributes; see [Publishing data](PUBLISHING_DATA.md) and [OGC layers](OGC_LAYERS.md).

**Analytics.** If the host page runs Matomo, Mapsight reports searches and feature selections by default. Set
`tracking: false` in `createOptions` to disable analytics events.

**Verification.** Inspect the browser network panel while zooming, filtering, and selecting a place: every request
should stay on your own origin. See [Privacy and visitor data flows](PRIVACY_DATA_FLOWS.md) for a DSGVO notice
template.

---

## Accessibility

Mapsight has not completed a formal third-party WCAG audit, and screen-reader interaction on the map canvas itself is
limited. See [Accessibility](../ACCESSIBILITY.md). Always test the finished TYPO3 page as a whole.

### German legal context (orientation, not legal advice)

- Federal public bodies follow BITV 2.0 and § 12a BGG; states and municipalities follow state law implementing EU
  Directive 2016/2102.
- Presumption of conformity relies on the EU-harmonised standard **EN 301 549 V3.2.1** (WCAG 2.1 AA); check whether
  V4.1.1 (WCAG 2.2 AA) has been cited in the EU Official Journal before your acceptance test. Testing against WCAG 2.2 AA
  covers both.
- Always provide the text list page alongside the map—both for usability and because BITV 2.0 does not mirror every
  exemption of the EU directive.

### Recommended preset options

```ts
createOptions: {
	plugins: createDefaultBrowserPlugins(),
	imagesUrl,
	lang,
	tracking: false,
	future: {v8_automaticHeadings: true, v8_attributionText: true},
	headings: {baseLevel: 3},
	uiState: {
		embeddedMap: true,
		skipLinks: true,
		pageTitle: {show: false},
		list: {show: true, renderGroupAs: "auto"},
		map: {show: true},
	},
},
```

Mapsight ships German and English UI strings; register additional catalogs for other site languages.

### Acceptance checklist (WCAG 2.2 AA)

| Criterion                 | Check on your TYPO3 page                                                                                   |
| ------------------------- | ---------------------------------------------------------------------------------------------------------- |
| 1.1.1 Non-text content    | Text list page covers the same places and its link precedes the map                                        |
| 1.3.1, 2.4.6 Headings     | Map headings continue the TYPO3 page outline without skipped levels                                        |
| 1.4.1 Use of colour       | Categories differ by symbol or label, never colour alone                                                   |
| 1.4.3, 1.4.11 Contrast    | Symbols, lines, and controls stand out clearly against the basemap                                         |
| 1.4.10 Reflow             | At 320 CSS px, list, filters, and dialogs need no horizontal scroll (map canvas exempt)                    |
| 2.1.1, 2.1.2 Keyboard     | All controls work by keyboard and focus can enter and leave the map cleanly                                |
| 2.4.11 Focus not obscured | Sticky TYPO3 headers and cookie banners do not cover focused controls                                      |
| 2.5.7 Dragging movements  | Keyboard pan/zoom works; verify whether non-drag pan controls are needed for touch users                   |
| 2.5.8 Target size         | Interactive controls are at least 24 × 24 CSS px (crowded map pins fall under the W3C essential exception) |
| 3.1.1, 3.1.2 Language     | Map UI language matches the TYPO3 site language                                                            |
| 4.1.3 Status messages     | Screen reader announces updated result counts after filtering                                              |

[`@mapsight/a11y-audit`](../../packages/a11y-audit/README.md) automates part of this audit; keyboard, screen-reader,
zoom, and real-basemap contrast checks still require manual verification.

---

## Reference extension plan

Rather than copying PHP classes and TCA into every TYPO3 site package, a dedicated Composer reference extension can
package this pattern cleanly.

### Planned scope and packaging decisions

| Area             | Planned approach                                                                                                                                                  |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Repository       | Separate repository alongside `open-mapsight/embed` so releases follow TYPO3 LTS cycles                                                                           |
| Naming           | Neutral extension key and display title compliant with [TRADEMARK.md](../TRADEMARK.md)                                                                            |
| License          | `GPL-2.0-or-later` (aligned with TYPO3 core, compatible with GSB 11 `GPL-3.0-or-later` and MIT `embed`)                                                           |
| Targets (v0.1)   | TYPO3 13.4 and 14.3, GSB 11, Composer mode (`mapsight/embed: ^0.4`), external `boot.js` CSP mode                                                                  |
| Metadata         | `composer.json` `extra.typo3/cms` (`extension-key`, `version`, `Package.providesPackages`); `ext_emconf.php` only if publishing to TER (deprecated in TYPO3 14.2) |
| Deferred (v0.2+) | TYPO3 Caching Framework SSR + shared circuit-breaker adapters, GeoJSON-driven server-side text list                                                               |

### Planned extension layout

```text
map_embed/
├── composer.json
├── ext_localconf.php               # cHash excludedParameters (feature, module)
├── LICENSE
├── README.md
├── CHANGELOG.md
├── SECURITY.md
├── Build/
│   ├── content-block/              # Optional Content Block example (kept out of auto-registered ContentBlocks/)
│   └── map/                        # Host build template: entries/embed.ts, entries/boot.ts, vite.config.mts
├── Classes/
│   ├── Embed/
│   │   ├── MapEmbedRenderer.php
│   │   └── MapTopics.php
│   ├── Ssr/                        # Phase 2: Typo3SsrResultCache, CacheCircuitBreaker
│   └── ViewHelpers/
│       └── EmbedViewHelper.php
├── Configuration/
│   ├── Icons.php
│   ├── Services.yaml
│   ├── Sets/MapEmbed/
│   │   ├── config.yaml
│   │   ├── settings.definitions.yaml
│   │   └── setup.typoscript
│   └── TCA/Overrides/tt_content.php
├── Resources/
│   ├── Private/
│   │   ├── Language/               # locallang.xlf + de.locallang.xlf (+ *_db.xlf)
│   │   └── Templates/ContentElements/MapEmbed.html
│   └── Public/Icons/Extension.svg
└── Tests/
    ├── Functional/
    └── Unit/
```

### Milestones

| Milestone | Deliverable                                                                                          |
| --------- | ---------------------------------------------------------------------------------------------------- |
| M0        | Maintainer sign-off on repository name, TER extension key, license, and `mapsight/embed` `0.4.0` tag |
| M1        | Working TYPO3 13.4 + 14.3 extension (renderer, ViewHelper, classic content element, Site Set)        |
| M2        | Strict-CSP, cache-header, multi-map, `?feature=` 200 OK, and escaping unit/functional CI matrix      |
| M3        | End-to-end verification on a live GSB 11 installation (standard and hash-based CSP modes)            |
| M4        | Accessibility verification on an example page, documentation, and `0.1.0` release                    |
| M5        | Optional SSR sidecar adapters (`Typo3SsrResultCache`, `CacheCircuitBreaker`, `SsrPublish` hook)      |
| M6        | Server-rendered text-list plugin reading the same GeoJSON source so map and text stay in sync        |

---

## Troubleshooting

| Symptom                                                 | Likely cause                                                     | Reference                                             |
| ------------------------------------------------------- | ---------------------------------------------------------------- | ----------------------------------------------------- |
| Backend topic select list is empty                      | No topics in site `config.yaml`, or preset not in allowlist      | [Topics and site settings](#topics-and-site-settings) |
| Empty map area; console reports blocked inline script   | Inline start script rendered without a matching nonce            | [Content Security Policy](#content-security-policy)   |
| List shows places, but map shows no marker symbols      | Older `@mapsight/traffic-style` (`<= 5.10.2`) blocked on `blob:` | [Content Security Policy](#content-security-policy)   |
| Console reports invalid digest in `integrity` attribute | GSB 11 `gsb-csp` hashed the asset path instead of file bytes     | [GSB 11](#gsb-11)                                     |
| Visitors stay on an older map build after deploy        | `boot.js` served with long-term `Cache-Control`                  | [Caching and share links](#caching-and-share-links)   |
| Share link (`?feature=…`) returns HTTP 404              | `feature` / `module` missing from `cacheHash.excludedParameters` | [Caching and share links](#caching-and-share-links)   |
| Grey map; tile requests return HTML from TYPO3          | `/tiles/` fell through to TYPO3 `index.php`                      | [Tiles, data and privacy](#tiles-data-and-privacy)    |

---

## Checklist — for IT / integrators

- [ ] `mapsight/embed` `^0.4` installed via Composer
- [ ] Map build deployed to `public/mapsight-assets/` with `.htaccess` / nginx rules; `boot.js` returns `Cache-Control: no-cache`
- [ ] Site topics configured in `config/sites/<site>/config.yaml` and aligned with `entries/boot.ts`
- [ ] CSP tested in `report` mode, then `enforce`; all marker symbols visible without `'unsafe-inline'` or `'unsafe-eval'`
- [ ] GSB 11: verified with `['integrity' => '']` and (if active) hash-based CSP directory rules
- [ ] All map, tile, and data requests stay on your own host
- [ ] `?feature=…` returns HTTP 200 without breaking page cache
- [ ] Multiple maps on one page boot cleanly with deduplicated assets
- [ ] Disabling JavaScript still shows the link to the text list page
- [ ] If SSR sidecar is enabled: private network only, separate TYPO3 caches for fragments and circuit breaker, fail-open verified
- [ ] Accessibility review completed and reflected in the site’s accessibility statement

## Checklist — for CMS editors

- [ ] Insert the "Map" content element and select a topic—do not paste raw `<script>` snippets
- [ ] Link the text page listing the same places
- [ ] Give the content element a clear heading naming the map topic
- [ ] Preview the page on a small mobile viewport
- [ ] Report missing topics or outdated data to IT instead of building an HTML workaround

---

## Related

- [CMS and PHP snippet embed](CMS_PHP.md)
- [Integration overview](OVERVIEW.md)
- [For CMS editors](CMS_EDITORS.md)
- [Config reference](CONFIG_REFERENCE.md)
- [tile-proxy](TILE_PROXY.md) and [Privacy and visitor data flows](PRIVACY_DATA_FLOWS.md)
- [SSR and state hydration](SSR_HYDRATION.md)
- [Accessibility](../ACCESSIBILITY.md)
- [Masterportal and Mapsight coexistence](../ecosystem/COEXISTENCE.md)
- [`mapsight/embed` PHP library](https://github.com/open-mapsight/embed)
- TYPO3 documentation:
  [Content elements](https://docs.typo3.org/permalink/t3coreapi:adding-your-own-content-elements@14.3),
  [Assets](https://docs.typo3.org/permalink/t3coreapi:assets@14.3),
  [Content Security Policy](https://docs.typo3.org/permalink/t3coreapi:content-security-policy@14.3),
  [Site sets](https://docs.typo3.org/permalink/t3coreapi:site-sets@14.3)
