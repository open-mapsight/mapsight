# TYPO3 and GSB 11

## Add the files

The plugin prints the container and the data block. TYPO3 adds the two files:

```php
// $assets is TYPO3\CMS\Core\Page\AssetCollector
$assets->addStyleSheet('mapsight', '/mapsight/plan/assets/mapsight.css', [], ['external' => true]);
$assets->addJavaScript('mapsight', '/mapsight/plan/assets/boot.js', ['type' => 'module'], ['external' => true]);
```

- `external` keeps the address as it is. Without it, TYPO3 looks for the path in its file system, finds nothing and prints the tags without an address.
- With the same identifier for all maps, each file only appears once on the page.

## Extend the policy

TYPO3's own policy for websites is enough if the files, tiles and data of the map come from the same server. Anything else belongs into `config/sites/<site>/csp.yaml`, for example another server for tiles:

```yaml
enforce:
    inheritDefault: true
    mutations:
        - mode: extend
          directive: img-src
          sources:
              - "https://tiles.example.com"
```

- **`enforce` also switches the policy on**, for the whole website. If there is none yet, start with `report` in its place. TYPO3 then lists the violations in the backend module “Content Security Policy”.
- `extend` keeps what the directive already allows.
- Files only get TYPO3's nonce if their options contain `'csp' => true`, or `'useNonce' => true` before TYPO3 14.2. They need it if the policy allows neither `'self'` nor their folder.

## Caching

The `.htaccess` that comes with TYPO3 lets browsers keep scripts and stylesheets for a year. After an update, visitors would still get the old `boot.js`. Builds based on mapsight-host-starter contain an `.htaccess` with the [right rules](embed-markup.md#caching). On nginx, put them into the server configuration.

## If a link to a place shows an error page

Mapsight adds `feature` or `module` to the address when people share a place. With the settings of a new installation, TYPO3 answers unknown parameters with 404. Exclude them:

```php
// ext_localconf.php
array_push(
    $GLOBALS['TYPO3_CONF_VARS']['FE']['cacheHash']['excludedParameters'],
    'feature',
    'module',
);
```

## GSB 11

The extension `gsb_csp` changes two things. This section comes from its source code, versions 2.2.3 to 2.3.0-beta.9. Check the result on the page.

**It adds integrity attributes.** With `external`, it hashes the address instead of the file, so the browser blocks the file. An empty value turns the attribute off:

```php
$assets->addStyleSheet('mapsight', '/mapsight/plan/assets/mapsight.css', ['integrity' => ''], ['external' => true]);
$assets->addJavaScript('mapsight', '/mapsight/plan/assets/boot.js', ['type' => 'module', 'integrity' => ''], ['external' => true]);
```

**It can switch to a policy with hashes** (`GSB11_OPTION_4119_INTEGRITY_BASED_CSP_HASHES`). This policy has no nonce, and the files that `boot.js` loads have no hash. Allow their folder in both directives:

```yaml
enforce:
    inheritDefault: true
    mutations:
        - mode: extend
          directive: script-src
          sources:
              - "https://www.example.com/mapsight/plan/assets/"
        - mode: extend
          directive: script-src-elem
          sources:
              - "https://www.example.com/mapsight/plan/assets/"
```

This trusts every file in the folder, so only the deployment should be able to write to it.
