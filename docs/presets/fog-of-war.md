# Fog Of War

<!-- @include: ./_before.md -->

## Overview

`FogOfWar` provides an Age-of-Empires style fog system with 3 states:

- `visible`: fully transparent (currently seen)
- `explored`: darkened memory
- `unknown`: opaque, with dark clouds moving slowly in it

The border of the vision is soft and irregular, like the one of a cloud, and the places appear and fade little by little.

It works well inside `Viewport`, supports smooth rendering, and can expose visibility queries for gameplay objects.

## Basic Usage

```html
<Canvas>
  <Viewport worldWidth={2048} worldHeight={2048} sortableChildren={true}>
    <FogOfWar
      mapWidth={2048}
      mapHeight={2048}
      tileSize={32}
      smooth={true}
      renderScale={2}
      edgeSoftness={22}
      visionSources={visionSources}
      updateHz={15}
      zIndex={1000}
    />
  </Viewport>
</Canvas>

<script>
  import { computed, signal } from 'canvasengine'
  import { FogOfWar } from '@canvasengine/presets'

  const playerX = signal(300)
  const playerY = signal(260)

  const visionSources = computed(() => [
    { x: playerX(), y: playerY(), radius: 220, enabled: true },
  ])
</script>
```

## Props

| Prop | Type | Default | Description |
|------|------|---------|-------------|
| `mapWidth` | `number \| Signal<number>` | required | World/map width in pixels |
| `mapHeight` | `number \| Signal<number>` | required | World/map height in pixels |
| `tileSize` | `number \| Signal<number>` | `32` | Fog grid cell size in pixels |
| `smooth` | `boolean \| Signal<boolean>` | `true` | Smooth fog with clouds. `false` draws the plain cells of the grid |
| `renderScale` | `number \| Signal<number>` | `2` | Cells of the fog in a tile. The picture is smooth with `1` too: a higher value makes the vision more precise, for more CPU |
| `edgeSoftness` | `number \| Signal<number>` | `22` | Soft transition width (pixels) around vision circles |
| `visionSources` | `Array<VisionSource> \| Signal<Array<VisionSource>>` | `[]` | Vision emitters |
| `updateHz` | `number \| Signal<number>` | `15` | Fog recomputation frequency |
| `clouds` | `number \| Signal<number>` | `1` | How much the clouds are drawn, from `0` (a plain color, faster) to `1` |
| `cloudColor` | `string \| number \| Signal` | `'#4a5a74'` | Light color of the clouds |
| `edgeNoise` | `number \| Signal<number>` | `1` | How irregular the border of the vision is, from `0` (a perfect circle) to `1` |
| `fadeTime` | `number \| Signal<number>` | `250` | Milliseconds for a place to appear, or to go back into the fog. `0` for none |
| `colors` | `object \| Signal<object>` | `{ unknown: [0,0,0,1], explored: [0,0,0,0.55] }` | Fog colors/alpha |
| `initialExplored` | `boolean \| Signal<boolean>` | `false` | Reveal all as explored on start |
| `controller` | `FogOfWarController` | none | Exposes `clarityAt/isVisibleAt/stateAt` for object visibility logic |
| `zIndex` | `number \| Signal<number>` | inherited | Render order. The other display props, such as `alpha`, are forwarded too |

### Other Looks

```html
<!-- Light mist -->
<FogOfWar
  mapWidth={2048}
  mapHeight={2048}
  visionSources={visionSources}
  cloudColor="#d8e2ee"
  colors={{ unknown: [0.62, 0.68, 0.76, 1], explored: [0.6, 0.66, 0.74, 0.45] }}
/>

<!-- Plain black, with round borders -->
<FogOfWar mapWidth={2048} mapHeight={2048} visionSources={visionSources} clouds={0} edgeNoise={0} fadeTime={0} />
```

### `VisionSource`

```ts
type VisionSource = {
  x: number | (() => number)
  y: number | (() => number)
  radius: number | (() => number)
  enabled?: boolean | (() => boolean)
}
```

### `FogOfWarController`

```ts
import { createFogOfWarController } from '@canvasengine/presets'

const fog = createFogOfWarController()

fog.clarityAt(x, y) // 0..1
fog.isVisibleAt(x, y, 0.72) // true only in "very clear" zone
fog.isExploredAt(x, y) // true if already discovered
fog.stateAt(x, y) // "visible" | "explored" | "unknown"
```

## Gameplay Visibility Example

Use this when some objects should stay normal (current behavior), while others are visible only in clear vision.

```html
<Rect x={relicX} y={relicY} width={34} height={34} color="#ffd166" />
<Rect x={enemyX} y={enemyY} width={34} height={34} color="#5ee7ff" visible={enemyVisible} />

<FogOfWar
  mapWidth={worldWidth}
  mapHeight={worldHeight}
  visionSources={visionSources}
  controller={fog}
  smooth={true}
  renderScale={2}
  edgeSoftness={22}
/>

<script>
  import { computed } from 'canvasengine'
  import { createFogOfWarController } from '@canvasengine/presets'

  const fog = createFogOfWarController()
  const enemyVisible = computed(() => fog.isVisibleAt(enemyX() + 17, enemyY() + 17, 0.72))
</script>
```

## `fogVisibility` Directive

You can also attach visibility logic directly on an element.

```html
<Sprite
  image="enemy.png"
  x={enemyX}
  y={enemyY}
  fogVisibility={{
    controller: fog,
    mode: 'visible',
    threshold: 0.72,
    point: {
      x: computed(() => enemyX() + 16),
      y: computed(() => enemyY() + 16),
    },
    hideAs: 'visible'
  }}
/>
```

Directive options:

- `controller`: `FogOfWar` controller created with `createFogOfWarController()`
- `mode`: `'visible' | 'explored'` (`'visible'` by default)
- `threshold`: clear zone threshold (`0..1`, default `0.65`)
- `point`: optional sample point `{ x, y }` in world coordinates
- `hideAs`: `'visible'` (hide/show) or `'alpha'` (fade only)
- `hiddenAlpha`: alpha used when hidden with `hideAs: 'alpha'`
- `sampleHz`: recomputation frequency (default `30`)

## Notes

- `edgeNoise` and `fadeTime` only change the picture: the controller answers with the exact circles, at once.
- The clouds change the color of the fog, never its opacity: an opaque fog hides the map completely.
- Use `computed()` for `visionSources` so updates track unit movement naturally.
- For draw order over gameplay, set `Viewport sortableChildren={true}` and a high `zIndex` on `FogOfWar`.
- Current version uses circle vision per source (no LOS occlusion blocking yet).
