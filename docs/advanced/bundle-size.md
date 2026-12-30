# Size of a Game

A game only downloads what it uses. CanvasEngine and its presets are published as separate files, and the bundler (Vite, Rollup, webpack…)
removes the ones which are not imported. There is nothing to configure.

JavaScript downloaded by three small games, compressed with gzip:

| Game | Size |
|------|------|
| `Rect` and `Text` | 206 kB |
| The same with `Weather` | 236 kB |
| `Viewport`, a flex layout, `DOMContainer` and `Weather` | 308 kB |

About three quarters of the first one is PixiJS. A `Sprite` adds 3 kB to it. The flex layout of the last one takes 59 kB.

## Keep it small

- Import components by their name: `import { Weather } from '@canvasengine/presets'`. `import * as presets` followed by `presets[name]`
  keeps all of them.
- Import PixiJS by name too: `import { Sprite } from 'pixi.js'`, or `import * as PIXI` with `PIXI.Sprite`. When the whole `PIXI` object is
  given to something else, as in `window.PIXI = PIXI`, the game contains all of PixiJS (about 85 kB more).
- Do not import `WebGLRenderer`, `WebGPURenderer` or `CanvasRenderer`: PixiJS loads the right one by itself.
- Load a scene which is not needed at the start with `import()`.

## Loaded when needed

The browser downloads these libraries the first time an element needs them:

| Library | Size | Needed by |
|---------|------|-----------|
| howler | 10 kB | a `sound`, the sound of an animation or of a `typewriter` |
| joypad.js | 2 kB | `controls` |
| pretext | 14 kB | a `Text` with `wordWrap` |
| @pixi/layout and Yoga | 59 kB | an element whose place depends on the [layout](#layout) |

Until pretext is there, PixiJS measures the text. The height may change by a few pixels when it arrives.

### Layout

`Canvas` is a flex container. The layout library is downloaded with the first of these elements:

- An element with a layout prop (`display`, `gap`, `margin`, `right`, `flexGrow`…) or a size in percent.
- Directly in `Canvas`, anything other than a plain container: a `Sprite`, a `Text`, a `Rect`, or a `Container` with a size, a scale, a
  rotation, a skew or a pivot.

So a game does not need it when its `Canvas` only contains `Container` or `Viewport` elements without these props:

```html
<Canvas>
  <Container>
    <Sprite image="hero.png" x={100} y={50} />
  </Container>
</Canvas>
```

An element which waits for the library is hidden until it has its place. At the start, `bootstrapCanvas` resolves when the layout is
ready. You can also choose the moment:

```ts
bootstrapCanvas(root, App, { enableLayout: true })  // before the start: nothing appears later
bootstrapCanvas(root, App, { enableLayout: false }) // never: the layout props have no effect
```

## Components by name

A component can also be created from its name:

```ts
import { createComponent } from 'canvasengine'

const element = createComponent('Viewport', props)
```

A bundler does not see that this code needs `Viewport`. With the CanvasEngine plugin for Vite there is nothing to do: the plugin finds
these calls. When a file names a component it does not register itself, or uses a name which is only known in the game, all the components
of CanvasEngine stay in the game (up to about 60 kB more). Import the component when you can: `import { Viewport } from 'canvasengine'`.

`import '@canvasengine/presets'` alone, without any name, keeps the components the presets use internally, such as `RainTextureLayer`.

Without the plugin, register the components yourself. Otherwise `createComponent` throws an error for a component which is never imported:

```ts
import { registerAllComponents } from 'canvasengine'
import { registerAllPresets } from '@canvasengine/presets'

registerAllComponents()
registerAllPresets() // only for the internal components of the presets
```

## Without a bundler

In a page without a bundler, use `dist/index.global.js`: it is a single file. `dist/index.js` imports many small files.

## Measure it

In the repository of CanvasEngine, `pnpm build` then `pnpm test:size --files` builds these games, starts them in Chromium and shows each
downloaded file. The CI fails when a game becomes heavier than its limit in `tests/size/limits.json`. When the new weight is wanted, run
`pnpm test:size --update` and commit the file.
