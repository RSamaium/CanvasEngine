# canvasengine

## 3.0.0-next.2

### Minor Changes

- 1a160b6: New `accessible` prop on every element: it can be reached with the Tab key and is read by screen readers. `Button` gives its text and its `disabled` state.
- 67ea113: New `BitmapText` component, for the texts which change often: damage numbers, scores, timers. It takes the props of `Text` (`text`, `size`, `color`, `fontFamily`, `style`), or a bitmap font file with `font`.
- c840fce: `Container` accepts `cacheAsTexture`: its content is drawn once in an image, and again only when something changes inside, or when `cacheKey` changes if you give one.
- 94c80c1: New `Capture` component to show another element live (minimap, mirror), and `captureImage()` to take a picture of it. The element is named with `captureAs`.
- 92a15bb: New `Card3D` component: a card with two sides which turns in space, with `flip`, `tilt` and `perspective`.
- 142f642: New `Gif` component: shows an animated GIF, with `playing`, `loop` and `speed`.
- d519c42: The `color` of `Rect`, `Circle`, `Ellipse`, `Triangle` and `Text` accepts a gradient or an image, and `gradient()` makes one for a `draw` function.
- d1e622b: New `HTMLText` component: several styles in one text, with HTML tags or your own, and `escapeHTML` for what players write.
- d3e937c: The layout library (59 kB) is downloaded with the first element whose place depends on it. `bootstrapCanvas(root, App, { enableLayout: true })` loads it before the start, as before.
- c897e7a: The libraries for sound (howler), gamepads (joypad.js) and wrapped texts (pretext) are downloaded the first time an element needs them. `Howler` and `Howl` are still exported.
- 78cc77a: New `Particles` component: thousands of small images, created and moved by two functions (`create` and `update`).
- 2045d9b: New `RenderLayer` component and `layer` prop: draw an element above others while it keeps the position, scale and opacity of its parent, for example the name of a hero above the roofs.
- 91b6a85: New `Rope` component: an image bent along points, or a rope which hangs between two ends.
- e4feadd: A game only contains the components and the presets it uses: the packages are published as separate files. A small game downloads 14% less JavaScript, and 17% less with `Weather`.

  Each component registers itself when it is imported, which the compiler does for a template. `createComponent(name)` still works with a component which is never imported: the Vite plugin finds these calls and keeps the components. Update `@canvasengine/compiler` with `canvasengine`. Without the plugin, call `registerAllComponents()`. The `autoRegister` option has no effect anymore.

- 9807f17: `Text` accepts `letters` to animate each letter: `shake`, `wave`, `bounce`, `pulse`, `rainbow`, or your own function. It works with `typewriter`.
- 03c8509: New `useAssets()` to load the files of a scene with a progress bar, and `preloadAssets()` to prepare the next scene in the background.
- 562ca86: `preference: 'webgpu'` in `bootstrapCanvas` draws with WebGPU, and uses WebGL when it cannot start. Sprite shadows work with it, and effects written for WebGL only are named in the console.

### Patch Changes

- 53abf81: The agent waits for the libraries the engine downloads when an element needs them. Just after `run`, an element placed by the layout could be missing from the image.
- a1491fb: `click` is no longer called by the right and middle buttons of the mouse: an element with `click` and `rightclick` did both at once. `Button` is no longer pressed by them either. `pointertap` still receives every button.
- 1aa48c8: A signal inside the object given to a directive, as in `sound={{ src, playing }}` or `viewportFollow={{ speed }}`, updates the directive when it changes. `onUpdate` of a directive receives the path of this property as third argument.
- 55e4480: Fix what an HTML tag of a `DOMContainer` contains: the content of an `@if` which is already true is mounted (`mount`, `value={signal}`...), a `Sprite` and an asynchronous component are displayed at any depth, and the content of a condition or a loop stays at its place among the other tags
- a7a7eda: In a `DOMContainer`, the `blur` event of an HTML element calls its handler, and an `<svg>` is displayed as an element of the page instead of stopping the display of the scene.
- 247e48d: In production with Vite 8, each renderer of PixiJS (WebGL, WebGPU, Canvas) has its own file, and the browser only downloads the one it uses.
- 212ac9a: `Sprite`: it has the right size in a layout, such as directly in `Canvas`, when its image is loaded after the first layout. It was scaled for the size of the empty texture, thus drawn hundreds of times too large.

## 3.0.0-next.1

### Minor Changes

- 5165b1c: Add `@canvasengine/agent`, a remote control for CanvasEngine games. An AI agent (through MCP or WebMCP), a Vitest test or the console can read the scene, play with the keyboard and the pointer, and move the time frame by frame.

  `canvasengine` exports `getMountedCanvases()` and `onCanvasMount()`, which give tools access to the canvases of a page.

- 2fd04fb: - Enable component HMR on the Vite dev server: it was never active outside of this repository.
  - Compute `deltaRatio` without truncation, so sprite animations keep their speed at every refresh rate.
  - Report rejected `dependencies` with the component name, and add the `fallback` prop to show a component instead.
  - Keep `mount()` and `tick()` calls made after creating a nested component, and warn when they are called outside of a component setup.
- ca4e09f: Add `lazy()` to load the code of a component the first time it is shown, with `loading` and `fallback` components and `preload()`. A component created asynchronously in a condition is no longer shown when the condition changed while it was loading.

### Patch Changes

- 35fea6b: Include the MIT `LICENSE` file (copyright notice) in every published package.
- 4384d64: Freeze: an `animatedSignal` of a child of a frozen container ends after the container is unfrozen. It stayed at the value it had during the freeze. An animation resumed after a pause also keeps the options given to `set()`: it continues for the time it had left, and its promise is resolved.
- f3c8e71: Gamepad: `axisThreshold` is applied. The stick was ignored below 0.8 whatever its value, so a stick pushed in a corner did nothing.
- 4384d64: Gamepad: the left stick pushed in a corner holds two directions, such as `up` and `left`, instead of one cancelling the other. The right stick no longer moves the character, and a gamepad unplugged while a direction is held releases it.
- ddb93c6: Touch controls: the `Joystick` follows the finger that holds it outside of its circle, and another finger on a button no longer moves or releases it. A `Button` with a `controlName` presses its control once for one touch, instead of twice, and releases it when the finger is lifted outside of the button.
- 9ce702e: KeyboardControls: two direction keys held on two axes (such as up and left) no longer send nothing. Both directions apply, unless a control is bound to the diagonal (`bind: 'up_left'`), which then replaces them and repeats like a key. The other controls held (an action while moving) apply too.
- f48f394: A spritesheet larger than the graphics card accepts (4096 px on some phones) is drawn from smaller parts, instead of black.
- 526c744: The layout pass made before each render no longer visits the whole scene: it looks at the elements that have a layout, and visits the scene only when one of them changed.
- 7375a6c: The events of a tracked item of `loop` (`@for ... track`) now give the new item when its value changes: `click={() => select(item)}` no longer calls `select` with the old value. This includes HTML events in a `DOMContainer` and the callbacks given to a `Button`.
- 8c02742: A tracked item of `loop` (`@for ... track`) now redraws its content when its value changes: its children take the props of the new item, and its props follow the signals of the new item instead of the old one (a row whose text or style comes from the item, or from the item and another signal, no longer shows the old value). The components inside the item keep their own state and receive their new props, the computed ones included.
- 9406e49: Keep the declared display order of a component that renders a condition, a loop, a hot or a lazy component when it is shown inside another condition or loop.
- 3801d20: Read numeric props written as text (`<Rect x="10" width="20" />`) as numbers: `x="10"` placed the element at 100 and a shape with a text size was not drawn.
- 5165b1c: Fix two values that did not follow their signals:

  - a `Rect`, `Circle`, `Ellipse`, `Triangle` or `Graphics` outside a flex layout was drawn at its new size and stretched as well: a width going from 80 to 20 showed 5 pixels. Its `scale` is now left as it was given.
  - a text that starts and ends with quotes, such as `` text={`Score ${score()}`} `` or `text={"(" + score() + ")"}`, was read only once.

- 2e035c4: Free the memory of destroyed components:

  - the `computed()` and `effect()` created in the setup of a component are released when it is destroyed. They kept running, and kept the component in memory for as long as a signal they read.
  - the frames of a spritesheet are cut once for all the sprites that show it, instead of once per sprite and never freed.
  - a sprite destroyed before it was mounted, such as those of a tracked loop item drawn again, no longer throws `Cannot read properties of undefined (reading 'unsubscribe')`, which kept it in memory.

- e985066: Update `@signe/reactive` to 3.2.1.
- 39c3090: Use elapsed time from both raw and reset-envelope scheduler ticks for sprite
  animation playback, preserving speed when the rendering frame rate changes.
- 8eaa861: Viewport: the world is now a Pixi render group. Moving the camera no longer recomputes the transform of every element of the map, which makes scrolling on large maps cheaper. Nothing to change in the components.

  If you display tiles (`TiledMap`, `CompositeTileLayer`), update `@canvasengine/presets` too: with `@canvasengine/tilemap` 5.0.2 or older, the tiles move twice as much as the camera.

## 3.0.0-next.0

### Major Changes

- CanvasEngine v3. Adds the `@canvasengine/3d` package (View3D, Camera3D, Mesh3D, Model3D, lights and shadows, Sprite3D, particles, instances, surfaces, post-processing effects) built on `@pixi/3d`. Array props now track the signals they contain, array signals pass the array itself instead of change records, and the compiler reads bare signals in ternary attributes. `pixi.js` 8.23 or later is required. All v3 packages share one version.

## 2.6.0

### Minor Changes

- d9663e9: Update `@signe/reactive` to `^3.2.0` (re-exported by `canvasengine`). Sprites also keep their `sheet.params` and movement animation changes on hold while they or an ancestor are frozen, and replay the latest ones on unfreeze.

## 2.5.2

### Patch Changes

- e0abc2f: Sprite sheet animations are now time-based. The tick payload was read as the signal wrapper, so `deltaRatio` was always `undefined` and every animation advanced one tick per rendered frame (twice as slow at 30 fps). A sheet animation now lasts the time its frames say at any frame rate, skips several frames when a long frame passes them, and carries the extra time over when it loops.

## 2.5.1

### Patch Changes

- 814895c: Re-apply the updates received during a `freeze` by children rendered by `@for` / `loop()`, `@if` / `cond()` and dynamic components once the element is unfrozen (#81).

## 2.5.0

### Minor Changes

- a76df21: Add the `afterimage` directive: a sprite leaves fading, tinted copies of its current frame behind it while it moves (dash, haste), with `enabled`, `interval`, `duration`, `alpha`, `tint`, `blendMode` and `minDistance` options.

### Patch Changes

- a76df21: Re-apply the props that were skipped while an element was frozen once it is unfrozen.

## 2.4.1

All CanvasEngine packages are released together as 2.4.1.

### Patch Changes

- `KeyboardControls` now removes the `keydown` / `keyup` listeners it added on `document` when it is destroyed. They were never removed, so every destroyed `controls` kept listening to the keyboard and could not be garbage collected (#75).
- `GamepadControls` now unsubscribes from joypad.js when it is destroyed, so a closed UI no longer answers to the gamepad (#77). It no longer throws on init when the Gamepad API is missing (`window.joypad = {}`) (#78). New optional `stepInterval` gamepad option to limit how often a stick direction is applied while the stick stays pushed, so a menu cursor does not race through its entries (#79).
- presets: tilemaps are no longer drawn at the wrong position after a nested filter inside a filtered parent. `TilemapPipe` read the last entry of `globalUniforms._activeUniforms`, which is a per-frame pool and not a stack, so it picked up the nested filter pass. It now uses the current global uniform data (#76). `@canvasengine/tilemap` is now vendored in `packages/tilemap` (released as 5.0.2) and presets depends on it through the workspace.

## 2.4.0

All CanvasEngine packages are released together as 2.4.0.

### Minor Changes

- Support the `eventMode` prop on display objects. An explicit value such as `eventMode="none"` wins over the `"static"` mode set by event props, so a visual-only overlay no longer intercepts pointer events (#56).

### Patch Changes

- Load Yoga in `bootstrapCanvas` before components use layout (#57).
- Stop `CanvasSprite` initialization after the sprite is destroyed while its spritesheet is loading (#60).
- Apply `defineProps` type checks and defaults to signal props whose value is `undefined` (#66).
- presets: stop weather layers subscribing to the tick after destruction (#58).
- compiler: auto-import `computed`, `cond`, `loop` and `h` when only the script uses them (#63), skip regex literals when looking for `</script>` (#64), and export the types reachable from the public API (#65).
- compiler: PascalCase tags named like HTML elements, such as `<Video>`, `<Header>` or `<Map>`, are now compiled as components. Lowercase tags, and uppercase ones such as `<DIV>`, are still HTML elements.
- compiler: inline `<svg>` content is escaped, so backticks and `${` in the markup no longer break the generated code.
- compiler: the template grammar now returns a tree, and a separate code generator produces the template code. The generated code is unchanged.

## 2.1.1

### Patch Changes

- 5f24899: Fix nested and reactive flex containers so their dimensions are applied through Yoga before layout, defer layout creation until mount, and keep absolute percentage graphics aligned after their visual bounds are drawn.
- 61e4aec: Centralize Yoga layout prop normalization, make Canvas a complete responsive flex root, support reactive layout activation and deactivation plus display changes, automatically create parent containing boxes for relative child constraints, keep text at its authored scale by default, upgrade `@pixi/layout`, align the workspace on PixiJS 8.19, and add deterministic visual layout regression coverage.
