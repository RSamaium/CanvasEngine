---
"@canvasengine/presets": patch
---

`Fx` without `seed` draws its seed with `Math.random()`, and no longer takes the time of the computer. A game played again with the same `Math.random()`, as `@canvasengine/agent` does, gives the same image, which the screenshots of a test need. For a player, the effects still vary each time.
