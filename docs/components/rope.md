# Rope Component

Use `Rope` to bend an image along a line: a rope, a vine, a snake, a tentacle, the trail of a sword.

## A rope between two ends

```html
<Rope image="rope.png" from={hook} to={hand} slack={40} repeat={true} />

<script>
  import { signal } from 'canvasengine'

  const hook = { x: 100, y: 50 }
  const hand = { x: signal(300), y: signal(120) }
</script>
```

`slack` is what the rope has in excess: with 0 it is tight, with 40 it is 40 pixels longer than the distance, and it hangs. It follows both ends when they move.

## Along your own points

```html
<Rope image="vine.png" points={points} />

<script>
  import { signal } from 'canvasengine'

  const points = signal([[0, 0], [60, 20], [120, 0], [180, 40]])
</script>
```

The image is drawn from left to right: its left side is at the first point, its right side at the last one. Give more points for a smoother line.

A function is called at each frame, with the time in seconds. Here, a snake:

```html
<Rope image="snake.png" points={swim} />

<script>
  const swim = (time) => Array.from({ length: 30 }, (_, i) => [
    i * 14,
    Math.sin(i * 0.35 - time * 5) * 12,
  ])
</script>
```

## Properties

| Prop | Type | Default | Description |
|------|------|---------|-------------|
| `image` | `string` | | Image to bend |
| `texture` | `Texture` | | A PixiJS texture, used instead of `image` |
| `points` | `[x, y][]`, `{ x, y }[]` or `(time) => points` | | The line to follow |
| `from`, `to` | `{ x, y }` | | The two ends of a rope which hangs, used instead of `points` |
| `slack` | `number` | `0` | Between `from` and `to`: length in excess, in pixels |
| `segments` | `number` | `24` | Between `from` and `to`: number of straight parts of the curve |
| `thickness` | `number` | height of the image | Thickness, in pixels |
| `repeat` | `boolean` | `false` | Repeats the image along the rope, instead of stretching it over its whole length |

All of them can be signals.

## Good to know

- For a snake or a sword trail, keep the image stretched. For a rope or a chain, use a small image which repeats, with `repeat`.
- `repeat` needs an image of its own: it does not work with a part of a spritesheet.
- It is a drawing, not a physical simulation: the rope does not swing by itself. `points` can come from your physics engine.
- The points are in the coordinates of the component: `x` and `y` move everything.

<!-- @include: ./_display-object.md -->
