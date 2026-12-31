# @canvasengine/3d

## 3.0.0-next.2

### Patch Changes

- 42f50f2: `click` on a 3D node is now called by a tap with a finger, and no longer by the middle button of the mouse, as on a 2D element. `pointertap` still receives every button.

## 3.0.0-next.1

### Patch Changes

- 35fea6b: Include the MIT `LICENSE` file (copyright notice) in every published package.

## 3.0.0-next.0

### Major Changes

- CanvasEngine v3. Adds the `@canvasengine/3d` package (View3D, Camera3D, Mesh3D, Model3D, lights and shadows, Sprite3D, particles, instances, surfaces, post-processing effects) built on `@pixi/3d`. Array props now track the signals they contain, array signals pass the array itself instead of change records, and the compiler reads bare signals in ternary attributes. `pixi.js` 8.23 or later is required. All v3 packages share one version.

### Patch Changes

- Updated dependencies
  - canvasengine@3.0.0-next.0
