---
"@canvasengine/presets": minor
---

`FogOfWar` is drawn by a shader, so **the fog of existing games looks different**. Its cells are no longer visible, its border is soft and irregular, dark clouds move in the unknown parts, and the places appear and fade little by little. New props: `clouds`, `cloudColor`, `edgeNoise` and `fadeTime`. `clouds={0} edgeNoise={0} fadeTime={0}` gives a plain fog with round borders.

Only the cells around the vision are computed again, so a large map costs less CPU. The answers of the controller do not change. `FogOfWar` is now a container with a mesh, no longer a `Sprite`: it has no `texture`, and takes no place in the layout of its parent.
