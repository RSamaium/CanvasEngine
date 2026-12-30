---
"canvasengine": patch
---

`Sprite`: it has the right size in a layout, such as directly in `Canvas`, when its image is loaded after the first layout. It was scaled for the size of the empty texture, thus drawn hundreds of times too large.
