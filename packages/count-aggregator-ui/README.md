# @mapsight/count-aggregator-ui

Embeddable React components for Mapsight **count-aggregator** data: station selection wizards, time-series charts, CSV
export links, and optional map feature-detail metrics.

Uses [`@mapsight/count-aggregator-api`](https://github.com/open-mapsight/mapsight/blob/main/packages/count-aggregator-api/README.md) for HTTP access. Built-in labels support `de` and `en` with optional per-key overrides.

See the [documentation hub](https://github.com/open-mapsight/mapsight/blob/main/docs/README.md) for ecosystem and integration context.

## Install

```bash
npm install @mapsight/count-aggregator-ui @mapsight/count-aggregator-api
# or
pnpm add @mapsight/count-aggregator-ui @mapsight/count-aggregator-api
```

**Monorepo development** (from repo root):

```bash
pnpm --filter @mapsight/count-aggregator-ui build
```

## Peer dependencies

Install these in your app (they are not bundled):

| Package                 | Why                                                      |
| ----------------------- | -------------------------------------------------------- |
| `react`, `react-dom`    | Components and hooks                                     |
| `@tanstack/react-query` | Data fetching in `useStations`, `useAggregatedValues`, … |
| `react-select`          | Multi-select station picker                              |
| `@mapsight/ui`          | Shared form controls and layout primitives               |

## Required CSS

Import the package stylesheet **once** in your app entry. Host-page Tailwind alone does not include the `msca:` prefixed
utilities this package ships:

```ts
import "@mapsight/count-aggregator-ui/styles.css";
```

## Minimal embed

`CountAggregatorShell` is the default embed wrapper. It sets up React Query, package config, and the root element needed
for portals, theme CSS variables, and isolation inside host pages (class `msp-count-aggregator`).

```tsx
import "@mapsight/count-aggregator-ui/styles.css";

import {useMemo} from "react";

import {
	CountAggregatorShell,
	CountAggregatorWizard,
	createStationTypeAppsConfig,
	useStationTypesQuery,
} from "@mapsight/count-aggregator-ui";
import {QueryClient, QueryClientProvider} from "@tanstack/react-query";

const apiBaseUrl = "https://<tenant>.example.tld/msp/public/count-aggregator";
const queryClient = new QueryClient();

export function CountAggregatorEmbed() {
	return (
		<QueryClientProvider client={queryClient}>
			<CountAggregator />
		</QueryClientProvider>
	);
}

function CountAggregator() {
	// GET <apiBaseUrl>/station-types
	const {data: stationTypes, isError} = useStationTypesQuery(apiBaseUrl);

	const config = useMemo(() => {
		if (stationTypes === undefined) {
			return null;
		}

		const next = createStationTypeAppsConfig(stationTypes, {
			apiBaseUrl,
			locale: "en",
		});

		// Optional: override per-app UI (stepped wizard, chart defaults, features)
		const app = next.apps.bicycleSensorTotal;
		if (app !== undefined) {
			next.apps.bicycleSensorTotal = {
				...app,
				uiVariant: "stepped",
				features: {
					resolutionSelect: true,
					rawValues: true,
					chartTypeSelect: true,
					export: true,
					presets: false,
					events: false,
				},
			};
		}

		return next;
	}, [stationTypes]);

	if (isError) {
		return <p>The counting stations could not be loaded.</p>;
	}
	if (config === null) {
		return <p>Loading…</p>;
	}

	return (
		<CountAggregatorShell config={config} queryClient={queryClient}>
			<CountAggregatorWizard appId="bicycleSensorTotal" />
		</CountAggregatorShell>
	);
}
```

The station types are loaded outside of the shell, so the example has its own `QueryClientProvider`. Passing the same
`queryClient` to the shell shares the cache. `appId` is the `type` of one of the station types.

Key config fields on each app (`CountAggregatorAppConfig`):

- `stationType` — API path segment (e.g. `bicycleSensorTotal`)
- `uiVariant` — `"stepped"` (selection → result) or `"single-page"`
- `defaultResolution`, `resolutions` — `hourly` … `yearly`
- `features` — toggles for resolution select, Rohwerte, chart type, CSV export, presets, events, and the chart's
  [summary and table](#charts-as-text)

## Exports

| Entry                                      | Use when                                                                    |
| ------------------------------------------ | --------------------------------------------------------------------------- |
| `@mapsight/count-aggregator-ui`            | Full UI: wizards, charts, provider, hooks                                   |
| `@mapsight/count-aggregator-ui/headless`   | Provider, config helpers, hooks, date/chart prep — no CSS, no wizard/charts |
| `@mapsight/count-aggregator-ui/styles.css` | Required stylesheet (see above)                                             |

Main exports include `CountAggregatorShell`, `CountAggregatorWizard`, `TimeSeriesChart`, `TimeSeriesSummary`,
`TimeSeriesTable`, `OverviewChartPanel`, `useAggregatedValues`, `createTheme`, and smart-city metric mounts (see below).

The `/headless` entry also exports `CountAggregatorProvider`, `createStationTypeAppsConfig`, and chart data helpers
(`prepareChartValues`, `mapTimeSeriesToChartPoints`) for custom UIs that do not use the styled wizard.

**Runnable example:** headless demo
[`/count-aggregator/headless`](https://github.com/open-mapsight/mapsight/blob/main/apps/demos/src/count-aggregator/count-aggregator-headless-page.tsx)
(mock API via `pnpm --filter @mapsight/demos dev`).

## Comparison charts

Full station labels remain the tooltip default. A host application can opt into a compact tooltip
for charts with more than one series by setting `comparisonTooltip` on its app config:

```ts
config.apps.bicycleSensorTotal = {
	...config.apps.bicycleSensorTotal,
	comparisonTooltip: "compact", // default: "full"
};
```

Compact tooltips show a colour swatch, a short station identifier, the metric (such as minimum,
maximum or average), and the bucket value. They use the station's existing `originId` when it is
unique within the comparison and at most 20 characters; otherwise they use `#` plus the numeric
station ID. Identifiers beginning with `#` also use the numeric fallback to avoid collisions.
The full series label remains available as a title. Width and height are bounded on small screens;
long comparisons scroll within the tooltip. Single-series charts keep full labels in either mode.
This setting applies to the wizard, overview charts and direct `TimeSeriesChart` use.

Intraday axis ticks include dates when the selected range crosses a calendar-day boundary, and the
year when it crosses a year boundary. Single-day charts retain time-only ticks.

Line and area charts break at missing resolution buckets. Missing stations or metrics remain null,
are omitted from tooltips, and never become zero measurements or contribute to bucket statistics.
Gap rows exist only in the merged chart data; source measurements and exports remain unchanged.
Daily, weekly, monthly and yearly steps follow calendar dates, so DST changes never add gap rows.
API datetimes are parsed into UTC fields and step in UTC; `Date` values built from local fields
step in local time.

The built-in charts show station time in every visitor's time zone.
Standalone `TimeSeriesChart` keeps using browser-local dates by default. Pass `dateFields="utc"`
when supplying data from this package's hooks and mappers. These times carry no offset, so both readings of the hour that
repeats when clocks go back in autumn have the same time. A chart shows only the later one, with all its metrics; the
[table](#charts-as-text) lists both.
Gap expansion is limited to 5,000 rows plus one break marker for each remaining gap, so long outages
stay bounded while lines still break. Raw values have no fixed step, so the wizard keeps connecting
them; pass `breakAtGaps={false}` to `TimeSeriesChart` for other irregular series.

Station selections, result labels and full chart tooltips disambiguate duplicate display names
using an existing section description, type name, origin ID, or numeric ID, in that order. Unique
names keep their existing formatting. When the section description disambiguates, selections and
result labels show it as their usual description text, including selected values that otherwise
hide descriptions. Custom selectors can use the exported `buildStationLabels`
helper with the complete station collection to get the same labels.

## Charts as text

Every chart has a name for assistive technology: stations, metric and the period it draws. The left and
right arrow keys move from value to value, and a live region announces date, series and value once per move.
Values under the pointer are not announced.

The wizard and the overview charts also show:

- **A summary before the chart**: the period of the values, and one sentence per series with the total, the highest and the lowest value
  and their times. If an extreme occurs several times, the sentence gives the number and the first time.
  Only sums have a total; averages, minimums, maximums and raw values do not. Stations and metrics without
  measurements are named. With more than six series, a button shows the rest.
- **"Show as table" below the chart**: the rows of the CSV export, station by station in the selected order.
  Rows exist only while the table is open, 500 at a time with buttons for the next and previous rows. A year
  of hourly values has 8,760 rows per station, too many to render at once on a phone. The CSV download still
  has all rows in one file. A new selection starts at the first row again.

Both use all measurements, even if the chart itself is cut off at 5,000 points, so they can name a longer
period than the chart. They show the same local times as the axis, with seconds if two values fall
into the same minute.

When clocks go back in autumn, the table lists every reading of the repeated hour once, in the order of the
CSV export: 02:00, 02:30, and then 02:00 again. The mappers of this package mark the second pass with
`StationValue.isRepeated`. Set it for your own data too if one of several metrics can miss a value in that hour.
The chart draws the later value of each metric.

They are on by default. Turn them off per app:

```ts
features: {
	chartSummary: false,
	chartTable: false,
}
```

For a standalone `TimeSeriesChart`, render `TimeSeriesSummary` and `TimeSeriesTable` with the same props.
`prepareChartValues` returns `completeSeries` for them, next to the limited `chartSeries`:

```tsx
const {chartSeries, completeSeries} = prepareChartValues(
	stationIds,
	data,
	["sum"],
	"sum",
);
const props = {
	appId: "bicycleSensorTotal",
	selectedStationIds: stationIds,
	resolution: "daily",
	startDate,
	endDate,
	stationsById,
	dateFields: "utc",
} as const;

return (
	<>
		<TimeSeriesSummary {...props} chartSeries={completeSeries} />
		<TimeSeriesChart {...props} type="line" chartSeries={chartSeries} />
		<TimeSeriesTable {...props} chartSeries={completeSeries} />
	</>
);
```

Pass `rawValues` to all three for single readings instead of buckets. The texts then say "Raw values"
instead of the metric. The summary and the table work without `startDate` and `endDate`.

## CMS app-shell embed

For host CMS pages that paste HTML rather than bundle your app, use the public Vite plugins:

- [`@mapsight/vite-host-embed`](https://github.com/open-mapsight/mapsight/tree/main/packages/vite-host-embed) — `mapsightSnippetHtmlEntryPlugin` (build only the marked snippet region)
- [`@mapsight/vite-count-aggregator-embed`](https://github.com/open-mapsight/mapsight/tree/main/packages/vite-count-aggregator-embed) — assets-only deploy tree + `dist/snippets/count-aggregator.html`

Mark the paste-ready region in your HTML entry with `<!-- mapsight:snippet:start/end -->`, run `vite build`, deploy `assets/` + `.htaccess`, and paste the generated snippet into the CMS page.

## Embedding notes

- `CountAggregatorShell` composes `CountAggregatorRoot`, TanStack Query, and `CountAggregatorProvider` for the common
  embed case.
- Use the lower-level `CountAggregatorRoot` / `CountAggregatorProvider` exports when your host app already owns a shared
  `QueryClientProvider`.
- Optional theming: `createTheme({ colors: { primary: "#0066cc" } })` passed to `CountAggregatorRoot`.
- Wizard controls use the `msca:` Tailwind prefix to reduce clashes with host CMS styles.
- Import **one** package stylesheet (`@mapsight/count-aggregator-ui/styles.css`). Do not `@source` this package from the
  host Tailwind build.
- Mount overlays (flatpickr, react-select menus) stay under `.msp-count-aggregator` — do not point portals at
  `document.body` in CMS embeds.
- Prefer loading host/CMS CSS first, then Mapsight + count-aggregator styles, so package rules win inside the mount.

## Run the demo locally

The [developer demos](https://github.com/open-mapsight/mapsight/tree/main/apps/demos) app includes a stepped `bicycleSensorTotal` wizard backed by a **mock API** — no live tenant or `.env` secrets.

```bash
# from repo root
pnpm install
pnpm --filter @mapsight/demos dev
```

Open [http://localhost:5173/count-aggregator](http://localhost:5173/count-aggregator) for the styled wizard, or
[http://localhost:5173/count-aggregator/headless](http://localhost:5173/count-aggregator/headless) for a host-styled
custom UI using only the `/headless` entry (default Vite port).

The dev server serves JSON and CSV from `/mock/msp/public/count-aggregator`, reusing fixtures from
`@mapsight/count-aggregator-api`. Implementation: `apps/demos/count-aggregator-mock/` and
`apps/demos/src/count-aggregator/`.

For package development with live rebuilds:

```bash
pnpm --filter @mapsight/demos dev:linked
```

## Smart-city metrics

`mountSmartCityMetrics` and `createSmartCityMetricsPartialContentHandler` integrate count-aggregator charts into map
feature-detail panels via placeholder markup. These use the same API base URL pattern as the wizard. Details live in
`src/feature-details-metrics/`; broader platform presets/events are not yet in the public OpenAPI contract.

Each chart is named after its label and period, and announces date and value under the arrow keys. Pass
`translations` in the options to override single texts, with the same keys as `CountAggregatorConfig.translations`.

## Testing

```bash
pnpm --filter @mapsight/count-aggregator-ui test
pnpm --filter @mapsight/demos test:e2e
```

Current unit coverage focuses on feature-details metrics helpers, date utilities, API mappers, chart data preparation, and metric widget config. The demos e2e suite opens the mock count-aggregator demo, selects a station in the stepped wizard, advances to the result step, and asserts the chart/CSV path, the table rows against the CSV export, and the values announced under the arrow keys.

## Configuration

Load station types from the public API, build config with `createStationTypeAppsConfig`, and render
`CountAggregatorWizard` inside `CountAggregatorShell`:

```tsx
const apiBaseUrl = "https://<tenant>.example.tld/msp/public/count-aggregator";
const {stationTypes, isPending} = useStationTypes(apiBaseUrl);

if (isPending || stationTypes === undefined) {
	return <p>Loading…</p>;
}

const config = createStationTypeAppsConfig(stationTypes, {apiBaseUrl});

return (
	<CountAggregatorShell config={config}>
		<CountAggregatorWizard appId="bicycleSensorTotal" />
	</CountAggregatorShell>
);
```

Feature flags should be configured via `features` on each app:

```ts
features: {
	resolutionSelect: true,
	rawValues: true,
	chartTypeSelect: true,
	export: true,
	presets: false,
	events: false,
}
```

`features` is the only source of truth for enabling optional UI. Platform-only URLs in `endpoints` are used only when
the matching feature is enabled, for example `features.events` with `endpoints.events` or `features.presets` with
`endpoints.presets`.

Set `locale: "de"` or `locale: "en"` on `CountAggregatorConfig` to choose built-in UI labels. Omit `locale` to derive it
from `document.documentElement.lang` with German fallback. Use `translations` for individual label overrides while the
project keeps the long-term i18n library decision open.

Dates and numbers of a chart, its summary and its table follow `locale` too, also when rendered on the server. Without
`locale` they use the page language. The region of the page counts in both cases if the language is the same, so
`lang="en-GB"` shows British dates, also with `locale: "en"`.

Texts of the charts contain placeholders such as `{series}` or `{total}`. Overrides can use them in any order, or leave
some out:

```ts
translations: {
	"chart.name": "Traffic chart: {subject}",
	"summary.total": "{series}: {total} in total, peak {max} on {maxTime}.",
}
```

The built-in texts with all their placeholders are in
[`src/lib/i18n.ts`](https://github.com/open-mapsight/mapsight/blob/main/packages/count-aggregator-ui/src/lib/i18n.ts).

Set `sectionHeadingAs` on `CountAggregatorConfig` to match wizard and chart section headings to the host page outline,
for example `"h2"` below a page's `h1`. The default remains `"h4"`.

## Related packages

- [`@mapsight/count-aggregator-api`](https://github.com/open-mapsight/mapsight/blob/main/packages/count-aggregator-api/README.md) — HTTP client and OpenAPI types
