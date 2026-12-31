# CanvasEngine game

The components are `.ce` files in `components/`. Documentation: https://canvasengine.net

After each change of a `.ce` file, verify it with the `canvasengine` MCP tools:

1. `check` the file, and fix its issues.
2. `run` the game, or the component alone.
3. Play what you changed with `act` and `step`, and read the result with `changed`, `inspect` or `screenshot`. Wait for something with `step` and `until`, and look at a movement or an effect with `film`.

Give an `id` to the elements that matter (`<Sprite id="hero" />`), to find them with `#hero`.
