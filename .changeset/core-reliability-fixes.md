---
"canvasengine": minor
"@canvasengine/compiler": patch
---

- Enable component HMR on the Vite dev server: it was never active outside of this repository.
- Compute `deltaRatio` without truncation, so sprite animations keep their speed at every refresh rate.
- Report rejected `dependencies` with the component name, and add the `fallback` prop to show a component instead.
- Keep `mount()` and `tick()` calls made after creating a nested component, and warn when they are called outside of a component setup.
