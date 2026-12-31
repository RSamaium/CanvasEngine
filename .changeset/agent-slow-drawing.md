---
"@canvasengine/agent": patch
---

A game with heavy shaders, such as the weather in full screen, is no longer taken for an infinite loop: the frames played between two calls are not drawn on the screen, as nobody sees them. `screenshot` after 100 frames takes less than a second instead of 20. With `headed`, each frame is still drawn.

When a game draws its own textures too slowly, the answer now has `framesLeft`, as for any slow game.

`createDriver()` accepts `hidden`, for a page that nobody watches.
