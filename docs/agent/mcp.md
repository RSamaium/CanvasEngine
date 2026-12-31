# MCP Server

The MCP server lets Claude Code, Cursor and other clients check, start and play your game. It starts your project on a dev server of its own and opens it in a browser of its own, with an empty profile. You do not need to run anything, nor to change `vite.config.ts`.

## Basic Usage

Install the package:

```bash
npm install @canvasengine/agent --save-dev
```

Create `.mcp.json` at the root of the project:

```json
{
  "mcpServers": {
    "canvasengine": {
      "command": "node",
      "args": ["node_modules/@canvasengine/agent/dist/mcp.js"]
    }
  }
}
```

Then tell the agent to use it, in `AGENTS.md` or `CLAUDE.md`:

```md
After each change of a `.ce` file, verify it with the `canvasengine` tools:
1. `check` the file.
2. `run` the game, or the component alone.
3. Play what you changed with `act` and `step`, and read the result.
```

### Options

Add them to `args`.

| Option | Default | Description |
| --- | --- | --- |
| `--root <folder>` | The current folder | Folder of the project, with its Vite configuration |
| `--headed` | Off | Shows the browser, to watch the agent play |
| `--width <px>` | `1280` | Width of the page |
| `--height <px>` | `720` | Height of the page |
| `--timeout <ms>` | `60000` | Longest time of a call, see [Slow Games](#slow-games) |

## Tools

| Tool | What it does |
| --- | --- |
| `describe` | Lists the components of the project, of the engine and of `@canvasengine/presets`, or the props of one of them |
| `check` | Checks `.ce` files without running them: syntax, unknown names, missing imports, unknown or missing props |
| `run` | Starts the game, a page of it, or one component alone with chosen props, then stops the time |
| `set_props` | Changes the props of the component started with `run` |
| `inspect` | Reads the scene, or every detail of one element |
| `act` | Presses a key, clicks, hovers, drags, scrolls or types |
| `step` | Plays a number of frames |
| `state` | Reads or changes what the game shares with [`expose()`](/agent/#share-the-state-of-the-game) |
| `screenshot` | Shows the page, or one element |
| `logs` | Reads the console |
| `stop` | Closes the game |

`act`, `step`, `state` and `set_props` answer with what changed, the new errors, and the impossible values:

```json
{
  "frame": 63,
  "changed": ["state.score: 0 -> 1", "#hero: x 100 -> 400", "#coin: visible true -> false"],
  "problems": ["#enemy: INVALID x=NaN"],
  "errors": [{ "level": "error", "message": "Error: The jump is broken", "count": 1 }]
}
```

The state comes first, then the elements with an `id`, then the others. Only the first 30 changes are listed, so give an `id` to what matters.

A click also tells which element received it, and warns when another one is in front of the target.

## Slow Games

A call takes at most three quarters of `--timeout`. When the game is too slow to play all its frames in this time, the answer tells how many are left, and the game goes on with the next call:

```json
{
  "frame": 772,
  "changed": ["#hero: x 100 -> 400"],
  "framesLeft": 2830,
  "warning": "The game is slow: only 770 of 3600 frames were played in 45 s."
}
```

A game that does not answer at all before `--timeout` is stuck, most often in an infinite loop. It is closed: call `run` again.

## Show One Component

`run` with `{ "component": "src/hero.ce", "props": { "label": "Alice" } }` shows only this component. When its template does not start with `<Canvas>`, it is placed in one.

Only the props given to `run` can change afterwards with `set_props`. Props are JSON values, so a function cannot be given.

::: warning
The page does not follow your edits: call `run` again after each change. `Math.random()` gives the same numbers on each run; choose others with `seed`.
:::

::: warning
`check` does not check types. A component without any issue can still behave wrongly, so it must be played.
:::
