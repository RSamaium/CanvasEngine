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

A component registers itself when it is imported. The compiler imports the components of a template, so this only matters when you create
components from a name which is not known before, as in an editor:

```ts
import { createComponent, registerAllComponents } from 'canvasengine'

registerAllComponents() // puts all the components in the game
const element = createComponent(name, props)
```

Without it, `createComponent('Viewport')` throws an error when the game never imports `Viewport`.

## Without a bundler

In a page without a bundler, use `dist/index.global.js`: it is a single file. `dist/index.js` imports many small files.

## Measure it

In the repository of CanvasEngine, `pnpm build` then `pnpm test:size --files` builds these games, starts them in Chromium and shows each
downloaded file. The CI fails when a game becomes heavier than its limit in `tests/size/limits.json`. When the new weight is wanted, run
`pnpm test:size --update` and commit the file.
