---
"canvasengine": minor
"@canvasengine/compiler": patch
---

The layout library (59 kB) is downloaded with the first element whose place depends on it. A small game downloads 189 kB of JavaScript instead of 247 kB. `bootstrapCanvas(root, App, { enableLayout: true })` loads it before the start, as before.
