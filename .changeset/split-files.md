---
"canvasengine": minor
"@canvasengine/presets": minor
"@canvasengine/compiler": minor
"@canvasengine/testing": patch
---

A game only contains the components and the presets it uses: the packages are published as separate files. A small game downloads 14% less JavaScript, and 17% less with `Weather`.

Each component registers itself when it is imported, which the compiler does for a template. `createComponent(name)` still works with a component which is never imported: the Vite plugin finds these calls and keeps the components. Update `@canvasengine/compiler` with `canvasengine`. Without the plugin, call `registerAllComponents()`. The `autoRegister` option has no effect anymore.
