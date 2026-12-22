---
"canvasengine": patch
---

The events of a tracked item of `loop` (`@for ... track`) now give the new item when its value changes: `click={() => select(item)}` no longer calls `select` with the old value. This includes HTML events in a `DOMContainer` and the callbacks given to a `Button`.
