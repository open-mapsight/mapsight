---
"@mapsight/ui": patch
---

On phones, the button that switches between list and map no longer covers the footer of the host page. It stays at the bottom of the screen while you scroll through the list and stops at the end of it.

If your page scrolls inside a container, make the new element `.ms3-viewport-button-end` sticky (`position: sticky; bottom: 0`) and the button in it absolute.
