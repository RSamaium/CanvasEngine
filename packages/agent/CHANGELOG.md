# @canvasengine/agent

## 3.0.0-next.2

### Minor Changes

- 38c1869: The MCP server has an `export_test` tool: it writes a Vitest test that plays again all that was played since the last `run`, then verifies the conditions you give, such as `state.score == 1` or `#boss gone`.

  In a test, `game.expect("state.score == 1")` verifies a condition without playing.

  A condition such as `#boss gone` is now met when the boss was already gone before the call. It was refused as an unknown element. A list or an object can be compared too: `state.items == ["key"]`.

- 2382abe: `check` and `describe` know the components of `@canvasengine/presets`: a wrong prop of `Weather`, or a name the package does not export, is reported.

  A slow game is no longer taken for an infinite loop and closed. It plays the frames it can in three quarters of the timeout, then the answer gives `framesLeft` and a `warning`. In a test, the call fails and the game stays open. New options: `--timeout` for the MCP server, and `maxDuration` for `createDriver()`.

  `changed` lists the state first, then the elements with an `id`, then the others: when there are too many changes, an element that was removed is no longer hidden by the ones that move.

  `problems` reports any prop that is `NaN`, such as `width`, and not only the positions. `Date()` without `new` works on a page driven by the agent.

- ce1d1e0: The agent can draw with the graphics card of the computer: `--gpu` for the MCP server, `gpu: true` in `run` for a test. Heavy shaders are much faster, and a game with `preference: 'webgpu'` really uses WebGPU. `run` tells what draws the game, and warns when no graphics card can be used.

  The default does not change: the processor draws, with the same result on every computer.

- 6164abd: `act` plays with more than a keyboard and a mouse:

  - Fingers: `tap`, `pinch`, and `touch_down`, `touch_move`, `touch_up` to hold a joystick while another finger taps a button. `run` with `touch` gives the page a touch screen, for a game that shows its joystick only on a phone.
  - Gamepad: `press`, `key_down` and `key_up` accept its buttons, such as `gamepad_a`, and `stick` pushes a stick.
  - Right button of the mouse: `click` and `drag` with `button: "right"`.

  In a test and in the page: `tap()`, `pinch()`, `touchDown()`, `touchMove()`, `touchUp()`, `stick()`, and the `button` option of `click()` and `drag()`.

  The camera of a `Viewport` is reported: `#map: camera.x 0 -> 100`. A map that moved gave no change. The mouse also sends `pointerover`, `pointerenter`, `pointerout` and `pointerleave`.

- 53abf81: `step` accepts `until`, a condition such as `state.score > 3`, `#hero.x >= 400` or `#boss gone`: the game stops as soon as it is met, and the answer tells why when it is not. In a test and in the page: `stepUntil()`.

  New tool `film`: it plays the game and returns several views in one image, of the whole canvas or of one element, to judge an animation, a color or a shader.

  `changed` tells what happened between the start and the end: the extremes of a value that came back, such as `y 300 -> 300 (min 200)` for a jump, and the elements that were added then removed.

### Patch Changes

- 1a160b6: New `accessible` prop on every element: it can be reached with the Tab key and is read by screen readers. `Button` gives its text and its `disabled` state.
- 7f0cfa5: Better actions on the HTML of a game:

  - A `DOMContainer` has its real size, so it can be clicked by its `id` or its text, such as `#menu` or `text=Play`. It was told to have no size.
  - The events of the mouse are sent with those of the pointer: `mousedown`, `mouseup`, `mousemove`, `mouseenter`, `mouseleave`... A field gets the focus when it is clicked.
  - A warning tells that a button is disabled, or that something is in front of it.

- ddb87e4: The `screenshot` tool of the MCP server refuses an argument that does not exist, as the other tools do. It ignored it, and showed the whole page instead of the element.
- 9a9e9d2: A game with heavy shaders, such as the weather in full screen, is no longer taken for an infinite loop: the frames played between two calls are not drawn on the screen, as nobody sees them. `screenshot` after 100 frames takes less than a second instead of 20. With `headed`, each frame is still drawn.

  When a game draws its own textures too slowly, the answer now has `framesLeft`, as for any slow game.

  `createDriver()` accepts `hidden`, for a page that nobody watches.

- 53abf81: The agent waits for the libraries the engine downloads when an element needs them. Just after `run`, an element placed by the layout could be missing from the image.
- 67ea113: New `BitmapText` component, for the texts which change often: damage numbers, scores, timers. It takes the props of `Text` (`text`, `size`, `color`, `fontFamily`, `style`), or a bitmap font file with `font`.
- c840fce: `Container` accepts `cacheAsTexture`: its content is drawn once in an image, and again only when something changes inside, or when `cacheKey` changes if you give one.
- 94c80c1: New `Capture` component to show another element live (minimap, mirror), and `captureImage()` to take a picture of it. The element is named with `captureAs`.
- 92a15bb: New `Card3D` component: a card with two sides which turns in space, with `flip`, `tilt` and `perspective`.
- 142f642: New `Gif` component: shows an animated GIF, with `playing`, `loop` and `speed`.
- d519c42: The `color` of `Rect`, `Circle`, `Ellipse`, `Triangle` and `Text` accepts a gradient or an image, and `gradient()` makes one for a `draw` function.
- d1e622b: New `HTMLText` component: several styles in one text, with HTML tags or your own, and `escapeHTML` for what players write.
- 78cc77a: New `Particles` component: thousands of small images, created and moved by two functions (`create` and `update`).
- 2045d9b: New `RenderLayer` component and `layer` prop: draw an element above others while it keeps the position, scale and opacity of its parent, for example the name of a hero above the roofs.
- 91b6a85: New `Rope` component: an image bent along points, or a rope which hangs between two ends.
- 9807f17: `Text` accepts `letters` to animate each letter: `shake`, `wave`, `bounce`, `pulse`, `rainbow`, or your own function. It works with `typewriter`.
- 03c8509: New `useAssets()` to load the files of a scene with a progress bar, and `preloadAssets()` to prepare the next scene in the background.
- Updated dependencies [67ea113]
- Updated dependencies [94c80c1]
- Updated dependencies [92a15bb]
- Updated dependencies [a7a7eda]
- Updated dependencies [142f642]
- Updated dependencies [d1e622b]
- Updated dependencies [d3e937c]
- Updated dependencies [c897e7a]
- Updated dependencies [78cc77a]
- Updated dependencies [2045d9b]
- Updated dependencies [247e48d]
- Updated dependencies [91b6a85]
- Updated dependencies [e4feadd]
  - @canvasengine/compiler@3.0.0-next.2

## 3.0.0-next.1

### Minor Changes

- 5165b1c: Add `@canvasengine/agent`, a remote control for CanvasEngine games. An AI agent (through MCP or WebMCP), a Vitest test or the console can read the scene, play with the keyboard and the pointer, and move the time frame by frame.

  `canvasengine` exports `getMountedCanvases()` and `onCanvasMount()`, which give tools access to the canvases of a page.

### Patch Changes

- 35fea6b: Include the MIT `LICENSE` file (copyright notice) in every published package.
- Updated dependencies [35fea6b]
- Updated dependencies [2fd04fb]
- Updated dependencies [5165b1c]
  - @canvasengine/compiler@3.0.0-next.1

## 2.7.0

### Minor Changes

- 5165b1c: Add `@canvasengine/agent`, a remote control for CanvasEngine games. An AI agent (through MCP or WebMCP), a Vitest test or the console can read the scene, play with the keyboard and the pointer, and move the time frame by frame.

  `canvasengine` exports `getMountedCanvases()` and `onCanvasMount()`, which give tools access to the canvases of a page.

### Patch Changes

- 35fea6b: Include the MIT `LICENSE` file (copyright notice) in every published package.
- Updated dependencies [35fea6b]
- Updated dependencies [2fd04fb]
- Updated dependencies [5165b1c]
  - @canvasengine/compiler@2.5.1
