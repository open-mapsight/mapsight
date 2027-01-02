# Feature-source load ownership

`load(controllerName, id)` starts a request for an existing source. Core assigns
its request number from a store-local sequence, independent of configurable or
rehydrated request metadata. A pending request suppresses another ordinary load;
`forceRefresh` starts a newer request. Removing and re-adding the same source does
not reuse its previous number.

Remove a source with `removeFeatureSource`, which deletes its key. Its refresh
timer then stops because the source no longer exists, and actions that address
the removed id later (for example a late `setData`, or an update queued for a
removed combined source) are ignored instead of recreating it.

This applies to every id that is not in the state, whether it was removed or
never existed. The `FeatureSourcesController` ignores `setData`, `setError`,
`loadSuccess`, `loadFailure`, `pauseRefreshUntilNextLoad`, the feature edit
actions (`addFeature`, `addFeatures`, `updateFeature`, `updateFeatureProperty`,
`updateFeatures`, `updateFeatureGeometry`, `removeFeature`, `removeFeatures`,
`removeAllFeatures`) and `undo`/`redo` for such an id. Before, `setData`,
`loadSuccess`, the feature edits and `undo`/`redo` threw, while `setError`,
`loadFailure` without a request number and `pauseRefreshUntilNextLoad` created a
partial source (only `error`/`isLoading`/`dataHistory`, or only `refreshPaused`)
that had no type or URL. A source must be created through configuration
(`set` or `mergeConfig` of `featureSources.<id>`) before anything is written to
it. `load` has always skipped ids that are not in the state.

The success/error actions produced by `load` carry that number. The
`FeatureSourcesController` accepts them only while the matching request is still
loading. This check happens in the reducer because asynchronous dispatch can
queue a completion before a host changes the source. An old success or failure
cannot recreate a removed source, overwrite a newer response/error, or replace
data written by a controlled edit, `setData`, or a real generic `set`/`merge` data change while the request was pending. Deep-equal data copies made by legacy config merging do not retire a request.

Changing a source's type, or an `xhr-json` source's URL, retires its old payload
and load state together: data, IDs, lookup index, fingerprints, error, loading
flag, update metadata (including `loadedAt`), refresh pause, and undo/redo
history.
History belongs to the old definition and cannot restore that collection into
the replacement. `doRefresh`, `timer`, filters, and other configuration are
retained. Unrelated configuration changes keep existing data and history.

Refresh timers check the current request number before scheduling another load.
A definition change retains that number so the existing timer can load the
replacement definition, even when nothing else calls `load`. Clearing the loading
flag rejects the old completion. An explicit new load assigns a new number and
retires the previous timer, preventing duplicate polling chains. The current
source continues polling. After failures it waits longer, see
[Live data](FEATURE_SOURCES.md#longer-waits-after-errors). A definition change
ends such a wait. The replacement neither waits for the answer of the old
request nor counts its late failure. This does not cancel the underlying fetch
or remove an otherwise valid URL-keyed document cache entry; the request can
still populate the existing cache for that URL.

Changes of the refresh settings take effect at once. A new `timer` applies to
the running wait. Without `doRefresh` or `timer`, the source has no timer; when
it is switched on again, a refresh that is due by then starts right away. If
something loaded the source while it was switched off, it refreshes only after
the next `load`. A `set` that replaces a whole source also removes its request
number, so the source refreshes only after the next `load`, too.
`pauseRefreshUntilNextLoad` ends the refreshing until something calls `load`.

`loadedAt` is the time at which the data was fetched, or confirmed by the server
with a 304. If the document cache answers, it is the time at which the cached
document was fetched. `setData` and a manual `loadSuccess` set it to now, while
edits, undo and a `load` that only reuses the data in the state keep it. In
contrast, `lastUpdate` changes with every write.

The public `loadSuccess` and `loadFailure` helpers remain usable without a
request number for hosts that deliberately write a completion. For a source that
exists, these manual unbound actions retain their previous behavior; for an id
that is not in the state they are ignored like every other source action (see
above). Passing the optional fourth argument binds a completion to a particular
loading request. Prefer `load` for network work so core owns the full
lifecycle.

Regression tests cover deferred responses in both completion orders, queued
completions, URL/type replacement, removal/re-addition, forced refresh,
in-flight deduplication, manual completion compatibility, edits with undo, and
retired/current refresh timers, including URL replacement without an explicit
reload after a completed or still-pending request. Existing cache, HTTP
validation, and singleflight tests continue to cover the document cache
independently.

## Waiting for data

The value of `dispatch(load(...))` says nothing about completion. `load` is an
async action: the store queues it and `dispatch` returns the action object, not a
promise. Inside, a load is skipped while another is pending, skipped while the
source has an error (unless `forceRefresh`), and ignored for a missing source;
refreshing sources also keep the thunk busy until their timer fires; failures are
caught and logged, not thrown. These rules deduplicate requests and are intended.
To wait for data, observe the state instead.

`@mapsight/core/lib/feature-sources/load-state` classifies one source:

| State     | Meaning                                                                         |
| --------- | ------------------------------------------------------------------------------- |
| `missing` | No entry for the id (never added, or removed).                                  |
| `idle`    | Configured, no data, no error, no request yet. Normal right after adding it.    |
| `loading` | A request is in flight. This includes a retry that still carries the old error. |
| `ok`      | Data is present, including an empty collection and data that was never loaded.  |
| `error`   | The last load or write failed. Stale data may still be present.                 |

`@mapsight/core/lib/feature-sources/when-settled` returns a promise that never
rejects. It works with any store that has `getState` and `subscribe`:

```typescript
import {load} from "@mapsight/core/lib/feature-sources/actions";
import {whenFeatureSourcesSettled} from "@mapsight/core/lib/feature-sources/when-settled";

store.dispatch(load("featureSources", "places"));
const {status, sources} = await whenFeatureSourcesSettled(
	store,
	"featureSources",
	["places", "events"],
	{timeoutMs: 10_000, signal},
);
// status: "settled" | "timeout" | "aborted"
// sources: {places: "ok", events: "error"}
```

By default it settles when every listed source is `ok`, `error` or `missing`.
Whether the load is dispatched before or after the call does not matter, since a
source that is still `idle` is not settled. Success and failure both settle, so
check `sources` (or `whenFeatureSourceSettled` for one source, which returns
`{status, state}`) before using the data. A source removed while waiting is
`missing`. A refreshing source (`doRefresh` with `timer`) settles on its data,
not on its timer, and keeps refreshing afterwards.

Options:

- `signal` ends the wait with `status: "aborted"`; `timeoutMs` ends it with
  `status: "timeout"`. There is no timeout by default. Both report the states
  at that moment.
- `isSettled(states)` replaces the condition, for example "any source has data,
  or none is loading":
  `(states) => Object.values(states).some((s) => s === "ok") || Object.values(states).every((s) => s !== "loading")`.
- `after: "next-completion"` waits for a request that starts after the call and
  ends. Use it after `load(..., {forceRefresh: true})` for a source that already
  has data, because the old data would settle the default condition before the
  queued load has started. A source counts as started once its `requestId` is a
  number that differs from the one it had when you called the helper. So a
  request that is already in flight at the call does not count, and neither does
  the completion of an earlier request that finishes before your refresh starts.
  To wait for whatever is pending right now, use the default condition instead.
  A forced refresh that replaces a pending request counts; the replaced request's
  late completion is dropped by the store. Until a request has started, the
  source is reported as `loading`. A source that is removed and added again is a
  new source and has to start its own request, so re-adding one with static data
  never counts. Comparing `lastUpdate` instead does not work, since a failed
  refresh does not change it. If no request starts (a load without `forceRefresh`
  on a source with an error is skipped), only `timeoutMs` or `signal` end the
  wait, so set one of them.

`sources` lists every id once, in the order given, in an object without a
prototype, so ids such as `__proto__` are safe. Duplicate ids are waited for
once, and an empty list resolves as `settled` at once without calling
`isSettled`. The condition may change the store or abort the signal; the wait
notices both, and the condition is never called re-entrantly.

The helper subscribes only while waiting; it unsubscribes, clears its timer and
removes the abort listener when it finishes. `combined` sources have data once the
controller has filled them, whether or not their members have loaded; wait for
the members to know about those. In React, `useFeatureSourceLoadState(id)` from
`@mapsight/ui/hooks/useFeatureSourceLoadState` returns the same classification.

## Noticing broken sources

Set `createOptions.onSourceStatus` to receive load failures and recoveries in the UI or headless store.
The callback is independent of `tracking` and also works with `tracking: false`. It is off by default.

```typescript
import type {SourceStatusHandler} from "@mapsight/ui-headless/source-status";

const onSourceStatus: SourceStatusHandler = (event) => {
	if (event.type === "sourceError") {
		console.warn(event.sourceId, event.httpStatus);
	} else {
		console.info(event.sourceId, "recovered");
	}
};
```

- `{type: "sourceError", sourceId: "places", httpStatus: 503}` is sent when a source with a URL (`xhr-json`) fails.
  `httpStatus` is missing if there was no answer, for example because of CORS, or if the data could not be read.
- `{type: "sourceRecovered", sourceId: "places"}` is sent when the same source loads again.

The store reports one event per change, not one per retry. The events do not contain the URL, because it can
include a key. If the document cache answers with stale data, no event is sent.

With server rendering, the handler also runs on the server for the sources that are loaded there. Keep the handler compatible with both environments.
