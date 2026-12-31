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

Or install the CanvasEngine skill, which says it too, with the syntax of the components:

```bash
npx skills add https://github.com/RSamaium/CanvasEngine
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
| `step` | Plays a number of frames, or [until something happens](#wait-for-a-moment) |
| `film` | Plays, and shows [several views in one image](#see-a-movement) |
| `state` | Reads or changes what the game shares with [`expose()`](/agent/#share-the-state-of-the-game) |
| `screenshot` | Shows the page, or one element |
| `logs` | Reads the console |
| `stop` | Closes the game |

`act`, `step`, `film`, `state` and `set_props` answer with what changed, the new errors, and the impossible values:

```json
{
  "frame": 63,
  "changed": ["state.score: 0 -> 1", "#hero: x 100 -> 400", "#coin: visible true -> false"],
  "problems": ["#enemy: INVALID x=NaN"],
  "errors": [{ "level": "error", "message": "Error: The jump is broken", "count": 1 }]
}
```

The state comes first, then the elements with an `id`, then the others. Only the first 30 changes are listed, so give an `id` to what matters.

A value that went further than its start and its end is given with its extremes: `#hero: y 300 -> 300 (min 200)` is a jump. An element that came and went between the two is there too: `#bullet: added then removed`.

A click also tells which element received it, and warns when another one is in front of the target, or when the button is disabled.

## Wait for a Moment

`step` with `until` stops as soon as a condition is met, for example `{ "until": "#boss gone", "frames": 1200 }`. `frames` is then the most frames to play, 600 by default.

| Condition | Met when |
| --- | --- |
| `state.score > 3` | A value shared with [`expose()`](/agent/#share-the-state-of-the-game) is high enough. `state.player.hp` reads inside an object |
| `#hero.x >= 400` | An element is far enough |
| `#hero.visible == false` | An element is hidden |
| `#message.text == Game over` | A text is shown. The quotes are optional |
| `#boss exists`, `#boss gone` | An element is added, or removed |
| `state.lives changes` | A value is not the same as at the start |

The operators are `>`, `>=`, `<`, `<=`, `==` and `!=`. The properties of an element are `x`, `y`, `width`, `height`, `rotation`, `alpha`, `scale.x`, `scale.y`, `text`, `visible` and `onScreen`. The element is found with a [selector](/agent/#find-elements).

The answer has `reached`, and `played`, the number of frames. When the condition was not met, `warning` tells the last value, or which name does not exist:

```json
{
  "frame": 602,
  "changed": ["state.score: 0 -> 2"],
  "reached": false,
  "played": 600,
  "warning": "\"state.score > 3\" was not reached: it is 2."
}
```

To hold a key meanwhile, use `act` with `key_down` before, and `key_up` after.

## See a Movement

`film` plays the game and returns one image with several views, at equal intervals, each with its frame. It shows what the numbers do not tell: an animation, a color, particles, a shader.

| Option | Default | Description |
| --- | --- | --- |
| `frames` | `60` | How long the film lasts |
| `shots` | `6` | Number of views, from 2 to 12. The first is taken before any frame, the last at the end |
| `selector` | The whole canvas | Follows one element. A small one is enlarged |

To film an action, start it with `act` just before.

::: warning
The film shows the canvas only. For the HTML placed over it, use `screenshot`.
:::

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
