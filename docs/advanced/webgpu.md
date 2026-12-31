# WebGPU

CanvasEngine draws with WebGL. To draw with WebGPU, the newer graphics API of the browsers:

```ts
import { bootstrapCanvas } from 'canvasengine'
import App from './app.ce'

const { app } = await bootstrapCanvas(document.getElementById('root'), App, {
  preference: 'webgpu',
})

console.log(app.renderer.name) // 'webgpu' or 'webgl'
```

When the browser or the machine cannot use WebGPU, WebGL is used instead: you have nothing to do. Your components do not change.

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `preference` | `'webgl' \| 'webgpu'` | `'webgl'` | What to try first |
| `webgpu` | `object` | | PixiJS options used only with WebGPU, for example `{ powerPreference: 'high-performance' }` |
| `webgl` | `object` | | PixiJS options used only with WebGL |

These options are read once, when the application starts: they cannot be signals.

## What is not shown with WebGPU

A shader is written for one API. Some presets only have a WebGL version, and are not shown with WebGPU:

- `Weather`: fog, snow, clouds and light rays. Rain and particles work.
- `DayNightCycle` and `NightAmbiant`: the colors of the scene do not change.

The console says it, once for each effect. If your game uses them, keep WebGL.

## Your own filters

Give both versions to a PixiJS filter, and it works everywhere:

```ts
import { Filter } from 'pixi.js'

const filter = Filter.from({
  gl: { name: 'my-filter', vertex, fragment },
  gpu: {
    vertex: { source: wgsl, entryPoint: 'mainVertex' },
    fragment: { source: wgsl, entryPoint: 'mainFragment' },
  },
  resources: {},
})
```

## Is it faster?

Not always. WebGPU helps most when the processor spends its time preparing many draw calls. Measure your own game on the devices of your players before you choose.
