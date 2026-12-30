# Spine Component

Use `Spine` to show a character animated with [Spine](https://esotericsoftware.com), and change its animation and its skin.

It is in a separate package, so the games which do not use it do not download it.

## Installation

```bash
npm install @canvasengine/spine @esotericsoftware/spine-pixi-v8
```

::: warning License
`@canvasengine/spine` is under the MIT license, but the runtime of Esoteric Software (`@esotericsoftware/spine-pixi-v8`) is not. You need
your own Spine license to use it in a game: read the [Spine Runtimes License](https://esotericsoftware.com/spine-runtimes-license).
:::

The runtime must have the same version (major.minor) as the Spine editor which exported the skeleton. The versions 4.2 and 4.3 are
supported. For a skeleton exported by Spine 4.2:

```bash
npm install @esotericsoftware/spine-pixi-v8@4.2
```

## Usage

```html
<Spine
  skeleton="/hero/hero.skel"
  atlas="/hero/hero.atlas"
  animation={state}
  skin="armor"
  x={200}
  y={400}
/>

<script>
  import { signal } from 'canvasengine'
  import { Spine } from '@canvasengine/spine'

  const state = signal('idle')
</script>
```

`state.set('walk')` goes from `idle` to `walk` in `mix` seconds.

The images named in the `.atlas` file must be next to it.

### Play an animation once

```html
<Spine
  skeleton="/hero/hero.skel"
  atlas="/hero/hero.atlas"
  animation={state}
  loop={loop}
  onComplete={finished}
/>

<script>
  import { computed, signal } from 'canvasengine'
  import { Spine } from '@canvasengine/spine'

  const state = signal('idle')
  const loop = computed(() => state() !== 'attack')
  const finished = (animation) => {
    if (animation === 'attack') state.set('idle')
  }
</script>
```

### Wear several skins

```html
<Spine skeleton="/hero/hero.skel" atlas="/hero/hero.atlas" skin={outfit} />

<script>
  import { signal } from 'canvasengine'
  import { Spine } from '@canvasengine/spine'

  const outfit = signal(['body/blue', 'hat/wizard', 'weapon/staff'])
</script>
```

When two skins have an image for the same place, the last one is shown.

## Properties

| Prop | Type | Default | Description |
|------|------|---------|-------------|
| `skeleton` | `string` | | URL of the skeleton, a `.skel` or a `.json` file |
| `atlas` | `string` | | URL of the `.atlas` file |
| `animation` | `string` | | Name of the animation to play. Without a name, the skeleton stays in its setup pose |
| `skin` | `string` or `string[]` | | Name of the skin, or several names to wear together |
| `mix` | `number` | `0.2` | Seconds to go from an animation to the next one. `0` changes at once |
| `loop` | `boolean` | `true` | Starts the animation again at its end |
| `playing` | `boolean` | `true` | `false` stops on the current pose |
| `speed` | `number` | `1` | Speed of the animations: `2` is twice as fast |
| `onComplete` | `(animation: string) => void` | | Called each time an animation reaches its end |
| `onEvent` | `(event) => void` | | Called for each event of the timeline: `event.data.name` is its name |
| `onReady` | `(spine) => void` | | Called when the skeleton is loaded, with the object of the Spine runtime |

All the props except the functions can be signals.

## Use the Spine runtime

`onReady` gives the object of the runtime, for what the props do not cover, such as moving a bone or playing a second animation at the
same time:

```js
const ready = (spine) => {
  spine.state.setAnimation(1, 'blink', true)
}
```

The track `0` belongs to the `animation` prop: use the other ones.

## Good to know

- `x` and `y` place the origin of the skeleton, often between the feet. Use `scale` to change the size: `width` and `height` are not
  adapted to a skeleton.
- The animation stops with `freeze`, like the rest of the game.
- Several `Spine` with the same files share their data and their images.

<!-- @include: ./_display-object.md -->
