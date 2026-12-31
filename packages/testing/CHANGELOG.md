# @canvasengine/testing

## 2.4.3

### Patch Changes

- e4feadd: A game only contains the components and the presets it uses: the packages are published as separate files. A small game downloads 14% less JavaScript, and 17% less with `Weather`.

  Each component registers itself when it is imported, which the compiler does for a template. `createComponent(name)` still works with a component which is never imported: the Vite plugin finds these calls and keeps the components. Update `@canvasengine/compiler` with `canvasengine`. Without the plugin, call `registerAllComponents()`. The `autoRegister` option has no effect anymore.

## 2.4.2

### Patch Changes

- 35fea6b: Include the MIT `LICENSE` file (copyright notice) in every published package.

## 2.1.1

### Patch Changes

- Updated dependencies [5f24899]
- Updated dependencies [61e4aec]
  - canvasengine@2.1.1
