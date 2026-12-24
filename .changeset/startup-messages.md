---
"@mapsight/core": patch
"@mapsight/lib-ol": patch
"@mapsight/ui": patch
---

Messages in the console now point to real problems. In development, a style name that the compiled style sheet does not have gets a warning with the names it has; so far such a layer often just stayed invisible. Server rendering and a normal start no longer log errors such as "Could not initialize WithInteractions" or "mount failed, no target", and debug output such as "UPDATE MAP SIZE ON RENDER" is gone.
