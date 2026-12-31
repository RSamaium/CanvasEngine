# Gradients and patterns

Wherever a component takes a `color`, you can give a gradient or an image instead: `Rect`, `Circle`, `Ellipse`, `Triangle` and `Text`.

## Gradient

```html
<Rect width={200} height={80} color={{ from: '#ff5f6d', to: '#ffc371', angle: 90 }} />
<Text text="Victory" size={60} color={{ from: '#ffe259', to: '#ff5f3c' }} />
<Circle radius={40} color={{ from: '#fff6c2', to: '#e0561b', radial: true }} />
<Rect width={200} height={80} color={{ colors: ['#ff5f6d', '#ffc371', '#47e0a0'], angle: 90 }} />
```

| Key | Type | Default | Description |
|-----|------|---------|-------------|
| `from`, `to` | color | | The first and the last color |
| `colors` | `color[]` | | More than two colors, at equal distances, used instead of `from` and `to` |
| `angle` | `number` | `180` | Direction in degrees, as in CSS: `0` goes up, `90` to the right, `180` down |
| `radial` | `boolean` | `false` | From the center to the edges |

The gradient goes from side to side of the shape, whatever its size: in a wide rectangle, 135 goes from the top left corner to the bottom right one.

## Image

```html
<Rect width={200} height={120} color={{ image: 'wood.png' }} />
<Rect width={600} height={400} color={{ image: 'grass.png', repeat: true }} />
<Text text="STONE" size={90} color={{ image: 'stone.png', repeat: true }} />
```

| Key | Type | Default | Description |
|-----|------|---------|-------------|
| `image` | `string` | | URL of the image |
| `texture` | `Texture` | | A PixiJS texture, used instead of `image`. Give `repeat` too: `{ texture, repeat: false }` |
| `repeat` | `boolean` | `false` | Repeats the image at its own size, instead of stretching it over the shape |
| `scale` | `number` | `1` | Size of the repeated image |

The shape is transparent until its image is loaded. Use a single image, not a part of a spritesheet.

In a text, an image is always repeated.

## With signals

The whole color can be a signal, and so can each of its values:

```html
<Rect width={200} height={20} color={{ from: '#47e0a0', to: end }} />

<script>
  import { signal } from 'canvasengine'

  const end = signal('#1f8f5f')
</script>
```

To go from a plain color to a gradient, use `computed`:

```js
const color = computed(() => selected() ? { from: '#ffd166', to: '#ef476f' } : '#444444')
```

A signal created with an object keeps an object: `signal({ from, to })` cannot be set to `'red'` later.

## Border

```html
<Rect
  width={130}
  height={80}
  borderRadius={12}
  color="#141a26"
  border={{ color: { from: '#ffd166', to: '#ef476f', angle: 90 }, width: 8 }}
/>
```

## In your own drawing

`gradient()` makes a PixiJS gradient for a `draw` function:

```html
<Graphics draw />

<script>
  import { gradient } from 'canvasengine'

  const gold = gradient({ from: '#ffe259', to: '#ff8a00' })
  const draw = (g) => g.star(50, 50, 5, 40).fill(gold)
</script>
```

The same gradient is made only once, even when the shape is drawn again at each frame.
