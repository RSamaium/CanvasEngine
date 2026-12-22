---
"canvasengine": patch
"@canvasengine/compiler": patch
---

Fix two values that did not follow their signals:

- a `Rect`, `Circle`, `Ellipse`, `Triangle` or `Graphics` outside a flex layout was drawn at its new size and stretched as well: a width going from 80 to 20 showed 5 pixels. Its `scale` is now left as it was given.
- a text that starts and ends with quotes, such as `` text={`Score ${score()}`} `` or `text={"(" + score() + ")"}`, was read only once.
