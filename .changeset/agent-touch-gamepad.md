---
"@canvasengine/agent": minor
---

`act` plays with more than a keyboard and a mouse:

- Fingers: `tap`, `pinch`, and `touch_down`, `touch_move`, `touch_up` to hold a joystick while another finger taps a button. `run` with `touch` gives the page a touch screen, for a game that shows its joystick only on a phone.
- Gamepad: `press`, `key_down` and `key_up` accept its buttons, such as `gamepad_a`, and `stick` pushes a stick.
- Right button of the mouse: `click` and `drag` with `button: "right"`.

In a test and in the page: `tap()`, `pinch()`, `touchDown()`, `touchMove()`, `touchUp()`, `stick()`, and the `button` option of `click()` and `drag()`.

The camera of a `Viewport` is reported: `#map: camera.x 0 -> 100`. A map that moved gave no change. The mouse also sends `pointerover`, `pointerenter`, `pointerout` and `pointerleave`.
