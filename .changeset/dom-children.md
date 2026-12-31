---
"canvasengine": patch
---

Fix what an HTML tag of a `DOMContainer` contains: the content of an `@if` which is already true is mounted (`mount`, `value={signal}`...), a `Sprite` and an asynchronous component are displayed at any depth, and the content of a condition or a loop stays at its place among the other tags
