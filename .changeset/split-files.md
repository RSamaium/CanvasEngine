---
"canvasengine": minor
"@canvasengine/presets": minor
"@canvasengine/testing": patch
---

A game only contains the components and the presets it uses: the packages are published as separate files. A small game downloads 14% less JavaScript, and 17% less with `Weather`.

`bootstrapCanvas` no longer registers all the components: each one registers itself when it is imported, which the compiler does for a template. To use `createComponent(name)` with a component which is never imported, call `registerAllComponents()`. The `autoRegister` option has no effect anymore.
