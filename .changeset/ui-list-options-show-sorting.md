---
"@mapsight/ui": minor
---

Add `showSorting` to `FeatureListOptionsPopover` and `useListOptionsController`, for places where sorting the list has no effect, such as a filter button shown while the list is hidden behind the map. With `showSorting={false}` the popover leaves out its Sorting section and is named "Filter list". A custom sort then no longer marks the trigger as active or makes the options resettable, and Reset leaves the sorting as it is. The default keeps today's behaviour.
