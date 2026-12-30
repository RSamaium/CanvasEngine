# Size of a Game

A game only downloads what it uses. CanvasEngine and its presets are published as separate files, and the bundler (Vite, Rollup, webpack…)
removes the ones which are not imported. There is nothing to configure.

JavaScript downloaded by three small games, compressed with gzip:

| Game | Size |
|------|------|
| `Rect` and `Text` | 247 kB |
| The same with `Weather` | 276 kB |
| `Viewport`, a flex layout, `DOMContainer` and `Weather` | 290 kB |

More than half of it is PixiJS.

## Keep it small

- Import components by their name: `import { Weather } from '@canvasengine/presets'`. `import * as presets` followed by `presets[name]`
  keeps all of them.
- When your game has no flex layout, turn it off. The layout library is then not downloaded, which saves about 58 kB:

```ts
bootstrapCanvas(root, App, { enableLayout: false })
```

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

Until pretext is there, PixiJS measures the text. The height may change by a few pixels when it arrives.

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
