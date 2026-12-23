---
"@canvasengine/presets": patch
---

Weather: fog, clouds and snow stay on the ground when the camera of a `Viewport` moves or zooms. The size of the view given to the shaders had the name of a global uniform of PixiJS (`uResolution`), which replaced it with the size of the screen: once zoomed, the pattern slid against the map. The pattern is now counted in world pixels, so it also keeps its size at every zoom.
