# Capture Component

Use `Capture` to show another part of the game, live: a minimap, a mirror, a security camera, the portrait of a character. Use `captureImage` to take one picture: the thumbnail of a saved game, a screenshot to share.

## Minimal example

Give a name to the element to show, then ask for it:

```html
<Viewport captureAs="world" worldWidth={2000} worldHeight={2000}>
  <Map />
</Viewport>

<Capture of="world" area="world" width={180} height={120} fps={10} />
```

`captureAs` works on any element: a `Viewport`, a `Container`, a `Sprite`...

## Properties

| Prop | Type | Default | Description |
|------|------|---------|-------------|
| `of` | `string` | required | The `captureAs` name of the element |
| `width`, `height` | `number` | size of the area | Size of the image. With only one, the other one follows the shape of the area |
| `fps` | `number` | `10` | Images by second. `0` takes only one image, then another one when a prop changes |
| `area` | `"view" \| "world" \| { x, y, width, height }` | `"view"` | What to show, see below |
| `fit` | `"cover" \| "contain" \| "fill"` | `"cover"` | When the image and the area have different shapes: cut, leave empty bands, or stretch |
| `background` | color | transparent | Color behind the content |
| `resolution` | `number` | the one of the canvas | Real pixels for one pixel of the image |

All of them can be signals.

### What to show

- `"view"`: what the camera of the `Viewport` shows now. For another element, the whole element.
- `"world"`: the whole world of a `Viewport`, for a minimap.
- A rectangle, in the coordinates of the element. It can follow someone:

```html
<Capture of="world" area={around} width={200} height={100} />

<script>
  import { computed } from 'canvasengine'

  const around = computed(() => ({ x: hero.x() - 100, y: hero.y() - 50, width: 200, height: 100 }))
</script>
```

## Take one picture

```js
import { captureImage } from 'canvasengine'

const picture = await captureImage('world', { width: 320 })
localStorage.setItem('save-1-picture', picture)
```

The result is a data URL. You can give it to `<Sprite image={picture} />`, to an `<img>`, or save it.

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `width`, `height`, `area`, `fit`, `background` | | | Same as the component |
| `resolution` | `number` | `1` | Real pixels for one pixel of the image |
| `format` | `"png" \| "jpeg" \| "webp"` | `"png"` | `jpeg` and `webp` are smaller, `jpeg` has no transparency |
| `quality` | `number` | the one of the browser | 0 to 1, for `jpeg` and `webp` |

The promise is rejected when no element has this name.

## Good to know

- Each image draws the element one more time. For a minimap, 5 to 10 images by second are enough. Nothing is drawn while the `Capture` is hidden or frozen.
- Put `Capture` **outside** the element that it shows: a picture cannot contain itself. A message in the console says so.
- The background color of the canvas is not part of an element: use `background`.
- Weather, fog of war and day/night are made for the camera of the player. With `area="world"`, they may cover only a part of the image: put them outside the captured element if you do not want them there.
- An element without `Viewport` is captured without its own position, scale and rotation.

<!-- @include: ./_display-object.md -->
