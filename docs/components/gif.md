# Gif Component

Use `Gif` to show an animated GIF.

```html
<Gif src="torch.gif" />
```

Stop it and start it again with a signal:

```html
<Gif src="torch.gif" playing={isLit} click={toggle} />

<script>
  import { signal } from 'canvasengine'

  const isLit = signal(true)
  const toggle = () => isLit.set(!isLit())
</script>
```

Play it once:

```html
<Gif src="explosion.gif" loop={false} onComplete={remove} />
```

## Properties

| Prop | Type | Default | Description |
|------|------|---------|-------------|
| `src` | `string` or `GifSource` | | URL of the GIF, or a source already read by PixiJS |
| `playing` | `boolean` | `true` | `false` stops on the current image |
| `loop` | `boolean` | `true` | `false` stops on the last image. To play it again, set `playing` to `false`, then to `true` |
| `speed` | `number` | `1` | Speed of the animation: `2` is twice as fast |
| `onComplete` | `() => void` | | Called at the end, when `loop` is `false` |
| `onLoop` | `() => void` | | Called each time the animation starts again |

`src`, `playing`, `loop` and `speed` can be signals.

`width`, `height` and `anchor` work as for a [Sprite](/components/sprite).

## Good to know

- Each image of the GIF takes its full size in the memory of the graphics card, even when the file is small: 60 images of 500 × 500 pixels take about 60 MB. For a character or an effect used everywhere, prefer a [spritesheet](/components/sprite).
- Two `Gif` with the same `src` share the same images.
- The animation stops with `freeze`, like the rest of the game.
- The reader of GIF files is downloaded only when a `Gif` is shown.

<!-- @include: ./_display-object.md -->
