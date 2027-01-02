---
"@canvasengine/presets": patch
---

`SpriteShadows` reads the `shadowCaster` of a sprite each time it draws its shadow, and no longer only when it scans the scene (`scanHz`). The shadow of a character no longer changes of size for a moment when its animation changes of scale, for instance when it starts or stops walking.
