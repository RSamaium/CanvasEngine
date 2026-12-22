# Mounted Canvases

These functions give access to the canvases of a page and to their Pixi application. They are made for tools, such as an inspector or [the agent](/agent/). In a component, use the [context](/api/context) instead.

## Basic Usage

```ts
import { getMountedCanvases, onCanvasMount } from "canvasengine"

const stop = onCanvasMount(({ app }) => {
  console.log(app.screen.width, app.screen.height)
})

const [canvas] = getMountedCanvases()
canvas?.element // the Canvas element
canvas?.app     // the Pixi application, whose stage holds the scene

stop()
```

| Function | Returns | Description |
| --- | --- | --- |
| `getMountedCanvases()` | `MountedCanvas[]` | The canvases on the page, oldest first |
| `onCanvasMount(listener)` | `() => void` | Calls `listener` when a canvas is mounted, before its first frame. Returns a function that stops listening |

A `MountedCanvas` has two properties: `element`, the `Canvas` element, and `app`, the Pixi `Application`.

::: tip
A hot reload in development can mount the canvas again: read it when you need it instead of keeping it.
:::
