# @mapsight/agent-skill

Helps coding agents and developers to put Mapsight maps into CMS pages. The package has two parts:

- **The skill [`mapsight-embed`](https://github.com/open-mapsight/mapsight/blob/main/packages/agent-skill/skills/mapsight-embed/SKILL.md)** tells an agent how to add a map, fix it and hand it over. It follows the [Agent Skills](https://agentskills.io) format.
- **`mapsight-verify`** checks a page with a map, as a command or as an MCP server. It reads the HTML, the headers and the files of the map. It needs no browser.

This is a prototype and not on npm yet.

## Check a page

You need Node.js 24 (from 24.15) or 26. In this repository:

```bash
pnpm install
node packages/agent-skill/src/cli.ts https://www.example.com/map
```

```text
https://www.example.com/map
Content Security Policy: enforced

FAIL csp/inline-script: The policy blocks the inline script that starts the map.
  > <script type="module"> (line 1)
  > default-src 'self'
  Fix: Use boot.js with a JSON data block, then the page needs no inline script. Or give the script a nonce that changes with every response.
  More: https://github.com/open-mapsight/mapsight/blob/main/packages/agent-skill/skills/mapsight-embed/references/content-security-policy.md

…

1 FAIL, 0 WARN, 3 CHECK, 13 as expected
Automated checks find only some barriers. This report is no proof of conformity with WCAG, EN 301 549 or BITV.
```

| Result  | Meaning                                       |
| ------- | --------------------------------------------- |
| `FAIL`  | Wrong, or the map does not work               |
| `WARN`  | Probably wrong, or the policy allows too much |
| `CHECK` | Needs a browser or a person                   |

Lines with `>` are quoted from the page. The exit status is 0 without `FAIL`, 1 with `FAIL`, and 2 if the check was not possible. `--help` shows all options.

### Examples

```bash
# A page that runs on this computer
mapsight-verify http://localhost:8080/map --allow-private

# A template, or the HTML of a page behind a login
mapsight-verify map.html --base-url https://www.example.com/map

# Would this policy work?
mapsight-verify https://www.example.com/map --csp "default-src 'self'; img-src 'self' data:; object-src 'none'"
```

**Controls of the map:** they only exist after the map has started. To check them, save `document.documentElement.outerHTML` from the browser console and check this file as well.

## What it checks

- **Embed:** container, JSON data block, `boot.js`, stylesheet, all files of the map, `integrity` and caching
- **Content Security Policy:** whether it blocks the map, and whether it allows more than the map needs, such as `'unsafe-inline'`, `'unsafe-eval'` or `blob:`
- **Accessibility:** language, title, zoom, landmarks, headings, keyboard access, and names of the map and its controls. This also works for OpenLayers, MapLibre and Leaflet

It does not see colours, focus or what happens after a click. [`@mapsight/a11y-audit`](https://github.com/open-mapsight/mapsight/blob/main/packages/a11y-audit/README.md) tests this in a browser. Whether a page meets WCAG or BITV is for people to decide.

## Set it up for an agent

**MCP server.** Most clients have a JSON file for this:

```json
{
	"mcpServers": {
		"mapsight": {
			"command": "node",
			"args": ["/path/to/mapsight/packages/agent-skill/src/cli.ts", "mcp"]
		}
	}
}
```

The server has the tool `check_map_page`. Clients that support skills over MCP also get the skill from it.

**Skill.** For all other clients, copy the folder [`skills/mapsight-embed`](https://github.com/open-mapsight/mapsight/tree/main/packages/agent-skill/skills/mapsight-embed) to the place where your agent looks for skills.

## Safety

- It only reads: it loads the page, its scripts and its stylesheets, and never runs them.
- It refuses addresses of this computer and its network. Only `--allow-private` changes that, and an agent cannot set it: for the MCP server, add it to `args`.
- It passes on text from the page only as quotes with `>`, because the page could contain instructions for the agent.

## Use it in code

```ts
import {toText, verify} from "@mapsight/agent-skill";

const report = await verify({url: "https://www.example.com/map"});
console.log(report.summary.fail === 0 ? "No FAIL" : toText(report));
```
