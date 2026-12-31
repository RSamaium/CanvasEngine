---
"@canvasengine/agent": minor
---

`step` accepts `until`, a condition such as `state.score > 3`, `#hero.x >= 400` or `#boss gone`: the game stops as soon as it is met, and the answer tells why when it is not. In a test and in the page: `stepUntil()`.

New tool `film`: it plays the game and returns several views in one image, of the whole canvas or of one element, to judge an animation, a color or a shader.

`changed` tells what happened between the start and the end: the extremes of a value that came back, such as `y 300 -> 300 (min 200)` for a jump, and the elements that were added then removed.
