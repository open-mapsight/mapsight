---
"@mapsight/core": minor
---

Add a pure spatial navigation engine in `@mapsight/core/lib/spatial-navigation/engine`. It projects point features into screen pixels with the view's centre, resolution, rotation and padding (`projectToScreen`, matching the OpenLayers pixel transform), ranks candidates in a direction cone by distance and off-axis offset with a deterministic natural id tie-break (`rankDirectionalCandidates`), groups coincident features into stacks (`groupCoincidentStops`), and resolves moves from the current feature, its last position when it is hidden, or the view centre (`moveInDirection`, `nearestStop`, `cycleStack`). Direction helpers map screen directions, compass bearings and rotation onto each other.
