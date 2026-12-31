# @canvasengine/testing

## 3.0.0-next.2

### Patch Changes

- e4feadd: A game only contains the components and the presets it uses: the packages are published as separate files. A small game downloads 14% less JavaScript, and 17% less with `Weather`.

  Each component registers itself when it is imported, which the compiler does for a template. `createComponent(name)` still works with a component which is never imported: the Vite plugin finds these calls and keeps the components. Update `@canvasengine/compiler` with `canvasengine`. Without the plugin, call `registerAllComponents()`. The `autoRegister` option has no effect anymore.

## 3.0.0-next.1

### Patch Changes

- 35fea6b: Include the MIT `LICENSE` file (copyright notice) in every published package.

## 3.0.0-next.0

### Major Changes

- CanvasEngine v3. Adds the `@canvasengine/3d` package (View3D, Camera3D, Mesh3D, Model3D, lights and shadows, Sprite3D, particles, instances, surfaces, post-processing effects) built on `@pixi/3d`. Array props now track the signals they contain, array signals pass the array itself instead of change records, and the compiler reads bare signals in ternary attributes. `pixi.js` 8.23 or later is required. All v3 packages share one version.

### Patch Changes

- Updated dependencies
  - canvasengine@3.0.0-next.0

## 2.1.1

### Patch Changes

- Updated dependencies [5f24899]
- Updated dependencies [61e4aec]
  - canvasengine@2.1.1
