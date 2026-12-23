---
"canvasengine": patch
---

Viewport: the world is now a Pixi render group. Moving the camera no longer recomputes the transform of every element of the map, which makes scrolling on large maps cheaper. Nothing to change in the components.

If you display tiles (`TiledMap`, `CompositeTileLayer`), update `@canvasengine/presets` too: with `@canvasengine/tilemap` 5.0.2 or older, the tiles move twice as much as the camera.
