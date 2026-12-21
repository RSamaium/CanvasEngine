---
"canvasengine": patch
---

A tracked item of `loop` (`@for ... track`) now redraws its content when its value changes: its children with the same shape take the props of the new item, and its props follow the signals of the new item instead of the old one (a row whose text or style comes from the item, or from the item and another signal, no longer shows the old value).
