---
"@canvasengine/presets": minor
---

`Weather`: three props for all the effects, which do nothing by default. `gusts` makes the wind rise and fall, `ambience` colors the scene with the light of the effect (`ambienceColor` to choose it), and `transition` fades from one effect to another. The snow no longer jumps when its wind changes.

The effects are drawn better, so **the weather of existing games looks different**. The rain leans with the wind and is visible on clear grounds, the snow has several depths and its blizzards blow, the sand has sheets of dust, the embers, the fireflies and the spores have a sharp heart, and there are more leaves, petals and ash, some of them blurred and close to the eye. `maxDrops` is higher in most of the particle presets: give a lower one to draw fewer particles.

`Weather` takes no place in the layout of its parent: directly in `Canvas`, it covers the scene instead of being put next to the other children.
