---
"canvasengine": patch
---

KeyboardControls: two direction keys held on two axes (such as up and left) no longer send nothing. Both directions apply, unless a control is bound to the diagonal (`bind: 'up_left'`), which then replaces them and repeats like a key. The other controls held (an action while moving) apply too.
