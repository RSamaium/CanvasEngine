---
name: canvasengine
description: Work on CanvasEngine projects and .ce components using the official documentation, and play the game to verify it works. Use to explain, create, review, modify, debug, or test CanvasEngine code, especially files ending in .ce, CanvasEngine reactivity with signals, computed, and effect, template directives such as @if and @for, component script/template/style structure, or CanvasEngine-specific syntax that mixes ideas from React, Vue, and Angular.
---

# CanvasEngine Project

## Documentation First

Before answering or editing CanvasEngine code, fetch and read the current documentation index:

```bash
curl -L https://canvasengine.net/llms.txt
```

If `curl` is unavailable, use an equivalent command or tool (`wget`, browser/web fetch, or another HTTP client). If network access is blocked, say that the current documentation could not be fetched and proceed only from local code plus any already available docs.

Use `llms.txt` as a table of contents:

1. Read the summary and section list.
2. Identify the Markdown documentation URLs relevant to the user request.
3. Fetch the relevant `.md` pages with `curl -L <url>` or an equivalent tool. The links start at the root of the site: `/components/sprite.md` is `https://canvasengine.net/components/sprite.md`.
4. Base implementation and explanations on those pages, not on assumptions from React, Vue, Angular, or PixiJS.
5. Mention the specific docs or examples consulted when the answer depends on them.

## Project Model

Treat CanvasEngine components as `.ce` files with:

- a script block for state, imports, functions, signals, `computed`, and `effect`
- component content/template markup
- an optional CSS style block

Prefer existing project conventions for file layout, imports, naming, and component composition. Inspect nearby `.ce` files before adding new patterns.

## Reactivity

CanvasEngine reactivity is centered on signals plus `computed` and `effect`.

Use the documentation to confirm exact APIs before writing code. Do not assume that signal usage is identical to Solid, Angular, Vue, React, or another framework.

Important template rules:

- In a template, `<Rect x />` means bind the `x` variable from the script scope. `x` may be a signal or a plain value. Do not interpret this as a boolean-only JSX prop.
- For reactive conditions, pass the signal/reference to the directive: use `@if (show)`, not `@if (show())`.
- For reactive loops, pass the signal/reference to the directive in the same spirit: use `@for` with the reactive source itself rather than eagerly calling or unwrapping it, unless the official docs for the exact case say otherwise.
- Keep signal reads/writes consistent with the documented CanvasEngine syntax for the context: script code and template code may differ.

## Verify in a Real Browser

A component that compiles can still behave wrongly. `@canvasengine/agent` runs the game in a browser and plays it, so do not tell the user that something works before you have played it.

When the tools of the `canvasengine` MCP server are available, use them after each change of a `.ce` file:

1. `check` the file, and fix its issues. It finds syntax errors, unknown names, missing imports, and wrong props.
2. `run` the game, or the component alone with its props.
3. Play what you changed with `act` (keys, mouse, text, fingers, gamepad) and `step`. For a game made for phones, call `run` with `touch`.
4. Read the answer: `changed` tells what moved, and `errors`, `problems`, and `warning` tell what went wrong. Use `inspect` for the details of an element.
5. Look at what numbers cannot tell, such as an animation, a color, or a shader: `film` for a movement, `screenshot` for one moment.

How to use them well:

- Before writing a prop from memory, call `describe` with the name of the component.
- The time is stopped between two calls, and 60 frames are one second. To wait for something, use `step` with `until`, such as `#boss gone` or `state.score > 3`, rather than a guessed number of frames.
- The page does not follow the edits: call `run` again after each one.
- Give an `id` to the elements that matter (`<Sprite id="hero" />`), to find them with `#hero`.
- To read or set a value that is not on the screen, share it from the script with `expose({ score })`, imported from `@canvasengine/agent`.

When the tools are not available, say that the game was not played, and offer to add them. Do not install anything without the agreement of the user. The setup is in `https://canvasengine.net/agent/mcp.md`: the `@canvasengine/agent` package as a dev dependency, and a server in `.mcp.json`. The client must be restarted afterwards.

To keep a check in the project, call `run`, play only what matters, then call `export_test` with what must be true at the end. It returns a Vitest test: put it with the other tests of the project, and run it. To write more by hand, see `https://canvasengine.net/agent/testing.md`.

## Implementation Checklist

When modifying a CanvasEngine project:

1. Fetch `llms.txt` and the relevant Markdown docs.
2. Inspect local examples with `rg --files -g '*.ce'` and read nearby components.
3. Preserve `.ce` component structure: script, content/template, optional style.
4. Use CanvasEngine primitives and directives instead of importing framework habits from React/Vue/Angular.
5. Verify shorthand bindings, reactive `@if`, and reactive `@for` syntax before finishing.
6. Play what you changed with the `canvasengine` tools, as described above.
7. Run the project’s relevant checks or at least a focused syntax/type check when available.
