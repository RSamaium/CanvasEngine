---
"@canvasengine/presets": patch
---

`Weather` and `FogOfWar`: they keep working in a tracked loop when their item is given again with the same key. The snow, the fog, the clouds and the rays stood still, and the fog of war was no longer updated. They also take the new props of the item.

`Weather`: `effect` can change while the component is mounted, between all the effects, the rain and the particles included. The effect is now drawn inside a container, which receives the display props.
