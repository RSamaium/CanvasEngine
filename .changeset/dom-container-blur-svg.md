---
"canvasengine": patch
"@canvasengine/compiler": patch
---

In a `DOMContainer`, the `blur` event of an HTML element calls its handler, and an `<svg>` is displayed as an element of the page instead of stopping the display of the scene.
