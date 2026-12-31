# Test a Game in a Browser

`@canvasengine/agent/vitest` starts your game, or one component, in a real browser and plays it from a test. Use it to test behavior: movement, collisions, menus. To test the logic of a component without a browser, see [Testing](/api/testing).

## Basic Usage

```ts
// @vitest-environment node
import { afterAll, beforeAll, expect, test } from "vitest"
import { run, type Game } from "@canvasengine/agent/vitest"

let game: Game

beforeAll(async () => {
  game = await run("src/game.ce")
}, 60_000)

afterAll(() => game?.close())

test("the hero moves to the right", async () => {
  const before = await game.get("#hero")
  await game.press("right", { frames: 30 })
  const after = await game.get("#hero")

  expect(after.x).toBeGreaterThan(before.x)
  expect(await game.errors()).toEqual([])
})
```

::: warning
The test must run in the `node` environment: the game is in the browser, not in the test. It works with any test runner, and in a plain Node script.
:::

::: tip
An agent can write such a test from a game it has just played, with the [`export_test`](/agent/mcp#keep-a-game-as-a-test) tool of the MCP server.
:::

## `run(target, options)`

`target` is the path of a `.ce` file, or a page of the project such as `/?level=2`. Default: `/`. The call fails, with the errors of the game, when it does not start.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `props` | `object` | `{}` | Props of the component. Only these can change with `setProps` |
| `touch` | `boolean` | `false` | Gives the page a touch screen, for a game that shows its joystick only on a phone |
| `seed` | `number` | `1` | Seed of `Math.random()` |
| `root` | `string` | The current folder | Folder of the project |
| `headed` | `boolean` | `false` | Shows the browser |
| `gpu` | `boolean` | `false` | Draws with the [graphics card](/agent/mcp#use-the-graphics-card), when there is one |
| `width`, `height` | `number` | `1280`, `720` | Size of the page |
| `timeout` | `number` | `60000` | Longest time of a call, in milliseconds. After it, the game is considered stuck. A call also fails, without closing the game, when its frames take more than three quarters of this time |

## Methods of `Game`

| Method | Description |
| --- | --- |
| `step(frames = 1)` | Plays frames, 60 per second |
| `stepUntil(condition, { frames = 600 })` | Plays until a [condition](/agent/mcp#wait-for-a-moment) is met, such as `"#enemy gone"`. Fails when it is not met in this number of frames |
| `expect(condition)` | Fails when a [condition](/agent/mcp#wait-for-a-moment) is false now, such as `"state.score == 1"`. No frame is played |
| `press(key, { frames = 3 })` | Holds a key, or a [button of the gamepad](/agent/mcp#touch-gamepad-and-right-click) such as `"gamepad_a"`, then releases it |
| `keyDown(key)`, `keyUp(key)` | Holds a key during other actions |
| `stick({ x, y }, { side = "left", frames })` | Pushes a stick of the gamepad, from -1 to 1. Without `frames`, it stays pushed until `{ x: 0, y: 0 }` |
| `click(target, { frames = 3, button = "left" })`, `hover(target)` | Uses the mouse on a [selector](/agent/#find-elements), or a point such as `{ x: 10, y: 20 }` |
| `drag(target, to, { frames = 10, button = "left" })` | Moves an element to another one, or to a point |
| `tap(target, { frames = 3 })` | Touches the screen with a finger that is free |
| `touchDown(target, { finger = 1 })`, `touchMove(to, { finger = 1, frames = 10 })`, `touchUp({ finger = 1 })` | Holds a finger during other actions |
| `pinch(target, scale, { frames = 10 })` | Spreads two fingers when `scale` is more than 1, or brings them together |
| `wheel(target, deltaY)` | Scrolls |
| `type(text, selector)` | Writes in an HTML field |
| `get(selector)` | The only element that matches. Fails when there is none, or several |
| `getAll(selector)` | The elements that match, 20 at most |
| `state()`, `setState(values)` | What the game shares with [`expose()`](/agent/#share-the-state-of-the-game) |
| `setProps(props)` | Changes the props given to `run` |
| `errors()` | The errors of the page |
| `screenshot(selector)` | A PNG, as a `Uint8Array` |
| `film({ frames = 60, shots = 6, selector })` | Plays, and returns [several views in one PNG](/agent/mcp#see-a-movement), as a `Uint8Array` |
| `close()` | Closes the browser |

Prefer `stepUntil` to a number of frames chosen by hand: the test still passes when the game becomes a little faster or slower.

```ts
await game.click("#play")
await game.stepUntil("#enemy exists")
await game.press("space")
await game.stepUntil("#enemy gone", { frames: 120 })
```

An element has `x`, `y`, `rotation`, `scale`, `alpha`, `text`, `visible`, `onScreen`, `interactive`, `box` (the rectangle covered on the canvas), `props`, `parent` and `children`. A `Viewport` also has `camera`, with `x`, `y` and `zoom`.
