---
"canvasengine": patch
---

The layout pass made before each render no longer visits the whole scene: it looks at the elements that have a layout, and visits the scene only when one of them changed.
