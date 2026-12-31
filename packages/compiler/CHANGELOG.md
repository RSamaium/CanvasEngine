# @canvasengine/compiler

## 3.0.0-next.2

### Minor Changes

- 67ea113: New `BitmapText` component, for the texts which change often: damage numbers, scores, timers. It takes the props of `Text` (`text`, `size`, `color`, `fontFamily`, `style`), or a bitmap font file with `font`.
- 94c80c1: New `Capture` component to show another element live (minimap, mirror), and `captureImage()` to take a picture of it. The element is named with `captureAs`.
- 92a15bb: New `Card3D` component: a card with two sides which turns in space, with `flip`, `tilt` and `perspective`.
- 142f642: New `Gif` component: shows an animated GIF, with `playing`, `loop` and `speed`.
- d1e622b: New `HTMLText` component: several styles in one text, with HTML tags or your own, and `escapeHTML` for what players write.
- c897e7a: The libraries for sound (howler), gamepads (joypad.js) and wrapped texts (pretext) are downloaded the first time an element needs them. `Howler` and `Howl` are still exported.
- 78cc77a: New `Particles` component: thousands of small images, created and moved by two functions (`create` and `update`).
- 2045d9b: New `RenderLayer` component and `layer` prop: draw an element above others while it keeps the position, scale and opacity of its parent, for example the name of a hero above the roofs.
- 247e48d: In production with Vite 8, each renderer of PixiJS (WebGL, WebGPU, Canvas) has its own file, and the browser only downloads the one it uses.
- 91b6a85: New `Rope` component: an image bent along points, or a rope which hangs between two ends.
- e4feadd: A game only contains the components and the presets it uses: the packages are published as separate files. A small game downloads 14% less JavaScript, and 17% less with `Weather`.

  Each component registers itself when it is imported, which the compiler does for a template. `createComponent(name)` still works with a component which is never imported: the Vite plugin finds these calls and keeps the components. Update `@canvasengine/compiler` with `canvasengine`. Without the plugin, call `registerAllComponents()`. The `autoRegister` option has no effect anymore.

### Patch Changes

- a7a7eda: In a `DOMContainer`, the `blur` event of an HTML element calls its handler, and an `<svg>` is displayed as an element of the page instead of stopping the display of the scene.
- d3e937c: The layout library (59 kB) is downloaded with the first element whose place depends on it. `bootstrapCanvas(root, App, { enableLayout: true })` loads it before the start, as before.

## 3.0.0-next.1

### Patch Changes

- 35fea6b: Include the MIT `LICENSE` file (copyright notice) in every published package.
- 2fd04fb: - Enable component HMR on the Vite dev server: it was never active outside of this repository.
  - Compute `deltaRatio` without truncation, so sprite animations keep their speed at every refresh rate.
  - Report rejected `dependencies` with the component name, and add the `fallback` prop to show a component instead.
  - Keep `mount()` and `tick()` calls made after creating a nested component, and warn when they are called outside of a component setup.
- 5165b1c: Fix two values that did not follow their signals:

  - a `Rect`, `Circle`, `Ellipse`, `Triangle` or `Graphics` outside a flex layout was drawn at its new size and stretched as well: a width going from 80 to 20 showed 5 pixels. Its `scale` is now left as it was given.
  - a text that starts and ends with quotes, such as `` text={`Score ${score()}`} `` or `text={"(" + score() + ")"}`, was read only once.

## 3.0.0-next.0

### Major Changes

- CanvasEngine v3. Adds the `@canvasengine/3d` package (View3D, Camera3D, Mesh3D, Model3D, lights and shadows, Sprite3D, particles, instances, surfaces, post-processing effects) built on `@pixi/3d`. Array props now track the signals they contain, array signals pass the array itself instead of change records, and the compiler reads bare signals in ternary attributes. `pixi.js` 8.23 or later is required. All v3 packages share one version.

## 2.5.0

### Minor Changes

- 305d728: Add `@canvasengine/compiler/browser`: a pure `compile(source)` with a pre-generated template parser, usable in a browser or a Cloudflare Worker (no `fs`, no Vite, no `eval`). The Vite plugin now calls the same `compileCe` function. `toFactory` turns a module, a compiled component included, into a function of its host, so a host can load modules from text and give them what they import.
