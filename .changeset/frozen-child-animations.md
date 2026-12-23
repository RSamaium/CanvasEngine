---
"canvasengine": patch
---

Freeze: an `animatedSignal` of a child of a frozen container ends after the container is unfrozen. It stayed at the value it had during the freeze. An animation resumed after a pause also keeps the options given to `set()`: it continues for the time it had left, and its promise is resolved.
