# @canvasengine/compiler

## 3.0.0-next.0

### Major Changes

- CanvasEngine v3. Adds the `@canvasengine/3d` package (View3D, Camera3D, Mesh3D, Model3D, lights and shadows, Sprite3D, particles, instances, surfaces, post-processing effects) built on `@pixi/3d`. Array props now track the signals they contain, array signals pass the array itself instead of change records, and the compiler reads bare signals in ternary attributes. `pixi.js` 8.23 or later is required. All v3 packages share one version.

## 2.5.0

### Minor Changes

- 305d728: Add `@canvasengine/compiler/browser`: a pure `compile(source)` with a pre-generated template parser, usable in a browser or a Cloudflare Worker (no `fs`, no Vite, no `eval`). The Vite plugin now calls the same `compileCe` function. `toFactory` turns a module, a compiled component included, into a function of its host, so a host can load modules from text and give them what they import.
