---
"@canvasengine/agent": patch
---

Better actions on the HTML of a game:

- A `DOMContainer` has its real size, so it can be clicked by its `id` or its text, such as `#menu` or `text=Play`. It was told to have no size.
- The events of the mouse are sent with those of the pointer: `mousedown`, `mouseup`, `mousemove`, `mouseenter`, `mouseleave`... A field gets the focus when it is clicked.
- A warning tells that a button is disabled, or that something is in front of it.
