---
"canvasengine": patch
---

Free the memory of destroyed components:

- the `computed()` and `effect()` created in the setup of a component are released when it is destroyed. They kept running, and kept the component in memory for as long as a signal they read.
- the frames of a spritesheet are cut once for all the sprites that show it, instead of once per sprite and never freed.
