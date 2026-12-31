# Particles Component

Use `Particles` for thousands of small images: sparks, snow, stars, bubbles, dust. You write two small functions: one creates a particle, the other moves it.

## Minimal example

```html
<Particles image="spark.png" count={5000} create={spawn} update={move} />

<script>
  const spawn = () => ({
    x: Math.random() * 800,
    y: Math.random() * 600,
    speed: 40 + Math.random() * 80,
  })

  const move = (particle, delta) => {
    particle.y += particle.speed * delta
    // Out of the screen: this particle starts again with `spawn`
    return particle.y < 600
  }
</script>
```

For ready-made explosions, magic and impacts, use [Fx](/presets/fx). For rain and snow, use [Weather](/presets/weather).

## Properties

| Prop | Type | Default | Description |
|------|------|---------|-------------|
| `image` | `string` | | Image of the particles. They appear when it is loaded |
| `texture` | `Texture` | white pixel | A PixiJS texture, used instead of `image` |
| `count` | `number` | `0` | Number of particles |
| `create` | `(index) => object` | | First values of a particle |
| `update` | `(particle, delta, index) => void \| boolean` | | Moves a particle at each frame. Return `false` to start it again with `create` |
| `dynamicProperties` | `object` | all, with `update` | What `update` changes. See [Performance](#performance) |

`image`, `texture` and `count` can be signals.

## Values of a particle

| Value | Default | Description |
|-------|---------|-------------|
| `x`, `y` | `0` | Position in the component |
| `scale` | `1` | In `create` only: sets `scaleX` and `scaleY` |
| `scaleX`, `scaleY` | `1` | Size |
| `rotation` | `0` | Radians |
| `tint` | white | Color applied to the image |
| `alpha` | `1` | Opacity |
| `anchorX`, `anchorY` | `0.5` | Center of the rotation and of the scale |

Add your own: `speed`, `life`, `angle`... They stay on the particle.

`delta` is the time since the last frame, in **seconds**: a speed is in pixels per second, whatever the frame rate. It is never more than 0.1, so nothing jumps when the player comes back to the page.

## A fire

```html
<Particles image="glow.png" count={400} create={spark} update={burn} blendMode="add" x={300} y={400} />

<script>
  const spark = () => ({
    x: (Math.random() - 0.5) * 40,
    scale: 0.3 + Math.random() * 0.4,
    tint: '#ff9a3c',
    life: Math.random(),
  })

  const burn = (p, delta) => {
    p.y -= 90 * delta
    p.life -= delta
    p.alpha = Math.max(0, p.life)
    return p.life > 0
  }
</script>
```

## Performance

All the particles are drawn together. The cost comes mostly from your `update` function: do not create objects in it.

By default, everything is sent to the graphics card at each frame when there is an `update`, and nothing without it. With a lot of particles, say what really changes:

```html
<Particles image="snow.png" count={20000} create={spawn} update={fall} dynamicProperties={{ position: true }} />
```

The names are `position`, `rotation`, `vertex` (scale and anchor), `uvs` (texture) and `color` (tint and alpha). It is read once, when the component is created.

## Limits

- All the particles use the same image. For several images, use several `Particles` or a spritesheet with the `texture` value of each particle.
- No children, no pointer events on a particle, and no place in a flex layout.
- `freeze` stops them, as any other component.

<!-- @include: ./_display-object.md -->
