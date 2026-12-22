# @canvasengine/compiler

## 2.5.1

### Patch Changes

- 35fea6b: Include the MIT `LICENSE` file (copyright notice) in every published package.
- 2fd04fb: - Enable component HMR on the Vite dev server: it was never active outside of this repository.
  - Compute `deltaRatio` without truncation, so sprite animations keep their speed at every refresh rate.
  - Report rejected `dependencies` with the component name, and add the `fallback` prop to show a component instead.
  - Keep `mount()` and `tick()` calls made after creating a nested component, and warn when they are called outside of a component setup.
- 5165b1c: Fix two values that did not follow their signals:

  - a `Rect`, `Circle`, `Ellipse`, `Triangle` or `Graphics` outside a flex layout was drawn at its new size and stretched as well: a width going from 80 to 20 showed 5 pixels. Its `scale` is now left as it was given.
  - a text that starts and ends with quotes, such as `` text={`Score ${score()}`} `` or `text={"(" + score() + ")"}`, was read only once.

## 2.5.0

### Minor Changes

- 305d728: Add `@canvasengine/compiler/browser`: a pure `compile(source)` with a pre-generated template parser, usable in a browser or a Cloudflare Worker (no `fs`, no Vite, no `eval`). The Vite plugin now calls the same `compileCe` function. `toFactory` turns a module, a compiled component included, into a function of its host, so a host can load modules from text and give them what they import.
