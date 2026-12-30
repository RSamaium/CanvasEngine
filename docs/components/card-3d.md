# Card3D Component

Use `Card3D` for a card with two sides which turns in space: a card game, a reward, a menu which leans under the mouse.

```html
<Card3D front="ace.png" back="back.png" flip={flip} click={turn} />

<script>
  import { animatedSignal } from 'canvasengine'

  const flip = animatedSignal(180, { duration: 600 })
  const turn = () => flip.set(flip() > 90 ? 0 : 180)
</script>
```

`flip` is an angle in degrees: `0` shows the front, `180` the back. The right side is chosen by itself while the card turns.

## Lean under the mouse

```html
<Card3D front="ace.png" anchor={0.5} x={200} y={200} flip={x} tilt={y} pointermove={lean} />

<script>
  import { signal } from 'canvasengine'

  const x = signal(0)
  const y = signal(0)
  const lean = (event) => {
    const point = event.getLocalPosition(event.currentTarget)
    x.set(point.x * 0.3)
    y.set(-point.y * 0.2)
  }
</script>
```

## Properties

| Prop | Type | Default | Description |
|------|------|---------|-------------|
| `front` | `string` or `Texture` | | Image of the front |
| `back` | `string` or `Texture` | | Image of the back. Without it, the front is seen from behind, reversed |
| `flip` | `number` | `0` | Turns the card like a page, in degrees |
| `tilt` | `number` | `0` | Leans the top of the card backwards, in degrees |
| `perspective` | `number` | `800` | Distance of the eye, in pixels. The smaller, the stronger the effect |
| `width`, `height` | `number` | size of the image | Size of the card seen from the front. With only one of them, the image keeps its proportions |
| `anchor` | `number` or `{ x, y }` | `0` | Point of the card placed at `x`, `y`. `0.5` is its center |

All of them can be signals.

## Good to know

- The card always turns around its center, whatever its `anchor`.
- `rotation` and `angle` still turn it flat on the screen, as for the other components.
- Clicks follow the visible shape: a card seen from its edge is hard to reach. Put the event on a `Container` around it if this is a problem.
- In a layout, the place of the card does not change while it turns.

<!-- @include: ./_display-object.md -->
