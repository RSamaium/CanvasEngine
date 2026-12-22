---
"canvasengine": patch
---

Viewport: the world is now a Pixi render group. Moving the camera no longer recomputes the transform of every element of the map, which makes scrolling on large maps cheaper. Nothing to change in the components.
