# Drive a Game with an AI Agent

The `@canvasengine/agent` package is a remote control for CanvasEngine games. It reads the scene, plays like a user, moves the time, and reports errors. An AI agent uses it to check that the components it writes really work, not only that they compile.

The same tools are available in four places:

| You want to use it from | Entry | Page |
| --- | --- | --- |
| Claude Code, Cursor or another MCP client | `canvasengine-mcp` | [MCP Server](/agent/mcp) |
| Vitest, or a Node script | `@canvasengine/agent/vitest` | [Tests](/agent/testing) |
| The console of your browser | `@canvasengine/agent/vite` | below |
| An agent in the page, yours or the one of the browser | `@canvasengine/agent` and `@canvasengine/agent/webmcp` | [In the Page](/agent/browser) |

## Installation

```bash
npm install @canvasengine/agent --save-dev
```

The MCP server and the tests open a real browser. They use Chrome, Chromium, Edge or Brave when one is installed, then a Chromium downloaded with `npx playwright install chromium`. To choose another one, put its path in the `CANVASENGINE_BROWSER` environment variable.

## Basic Usage

Add the plugin to try the remote control in the console of your browser:

```ts
import { defineConfig } from "vite"
import canvasengine from "@canvasengine/compiler"
import canvasengineAgent from "@canvasengine/agent/vite"

export default defineConfig({
  plugins: [canvasengine(), canvasengineAgent()]
})
```

Then run your dev server and write in the console:

```js
console.log($game.outline())                     // the scene, one line per element
$game.pause()                                    // the game stops
await $game.press("right", { frames: 30 })       // half a second to the right
$game.get("#hero").x
$game.resume()
```

The plugin works only on the dev server. It adds nothing to a build.

### Options

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `webmcp` | `boolean` | `false` | Also offers the tools to the agent of the browser, see [WebMCP](/agent/browser#webmcp) |

## Find Elements

| Selector | Finds |
| --- | --- |
| `#hero` | The element with `id="hero"` |
| `Sprite` | Every element with this tag. `Rect`, `Circle`, `Ellipse`, `Triangle` and `Svg` are drawn by `Graphics`, which is their tag |
| `Text#score` | Both conditions |
| `text=Play` | The elements whose text contains "play". In the HTML of a [`DOMContainer`](/components/dom-container), a click goes to the button that shows it |
| `e12` | The name given by the agent in the scene |
| `Sprite[0]` | The first match |
| `css=button` | An HTML element. Only to click, hover, drag, scroll, type or touch |

::: tip
Give an `id` to the elements that matter: `<Sprite id="hero" />`. A component does not receive the `id` for you, so write it on an element of its template.
:::

## Time

When the time is paused, `Date`, `performance.now()`, timers, animations and the `tick` of the engine stand still. `step(60)` plays exactly one second, as fast as the computer can. The same steps always give the same result, so a bug found once can be played again. `stepUntil("#boss gone")` plays until [something happens](/agent/mcp#wait-for-a-moment).

::: warning
CSS animations, videos and sounds follow the real time. The network too, but the images of the scene are waited for before the next frame.
:::

## Share the State of the Game

Positions and texts are read from the scene. For the rest, such as a score or a list of enemies, share values with `expose()`:

```html
<Canvas backgroundColor="#102030">
  <Text id="score" text={`Score ${score()}`} color="white" />
</Canvas>

<script>
  import { signal } from "canvasengine";
  import { expose } from "@canvasengine/agent";

  const score = signal(0);
  const enemies = signal([]);

  expose({ score, enemies: () => enemies().length });
</script>
```

A signal can be read and changed, a function is only read. `expose()` does nothing when no agent is on the page. To keep it in a published game, move `@canvasengine/agent` to your `dependencies`.
