# canvasengine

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
