# In the Page

The remote control runs in the page of the game and needs neither Node nor a server. An agent that is already in the browser can use it directly.

## Your Own Agent

For example, an online studio with a chat beside the game. Each tool has a `name`, a `description`, an `inputSchema` (JSON Schema) and an `execute` function: give the first three to the model, and run the ones it asks for.

```ts
import { bootstrapCanvas } from "canvasengine"
import { createDriver, tools } from "@canvasengine/agent"
import App from "./app.ce"

// Before the canvas, so that its timers can be paused
const driver = createDriver()
await bootstrapCanvas(document.getElementById("root"), App)

// For the model
const definitions = Object.values(tools).map(({ name, description, inputSchema }) => ({
  name, description, input_schema: inputSchema
}))

// When the model asks for a tool
async function callTool(name: keyof typeof tools, input: unknown) {
  try {
    return await tools[name].execute(driver, input)
  } catch (error) {
    // The message tells the model how to fix its call
    return { error: (error as Error).message }
  }
}
```

The available tools are `inspect`, `act`, `step`, `film`, `state`, `screenshot` and `logs`. `describe`, `check` and `run` read the files of a project, so they exist only in the [MCP server](/agent/mcp). To compile a component in the page, see [Compile without Node](/advanced/compile-without-node).

::: warning
- Keep the key of the model on your server, never in the page.
- Run code written by a model or a visitor in a sandboxed `<iframe>`, with the driver inside it.
- Do not ship the driver in a published game: anyone could play and change the state from the console.
:::

### `createDriver(options)`

Returns the driver of the page. There is only one: other calls return the same.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `paused` | `boolean` | `false` | Stops the time as soon as a canvas is mounted |
| `maxDuration` | `number` | No limit | Longest real time an action can take, in milliseconds. A slow game then plays fewer frames, and the result has `framesLeft` and a `warning` |
| `hidden` | `boolean` | `false` | Nobody watches the page: while the driver plays, WebGL draws nothing on the screen, which is much faster with heavy shaders. `screenshot` and `film` still show the right image |

Its methods are those of [`Game`](/agent/testing#methods-of-game), with these differences: `get`, `getAll` and `screenshot` answer without a promise, `screenshot` returns a data URL of the canvas without the HTML placed over it, `film` returns what changed with the data URL in `image`, `stepUntil` does not fail but answers with `reached`, the state is read with `getState()`, and there are also `pause()`, `resume()`, `outline()`, `problems()` and `getLogs(level)`.

## WebMCP

[WebMCP](https://developer.chrome.com/docs/ai/webmcp) lets a page offer tools to the agent of the browser. On the dev server, turn it on in the plugin:

```ts
canvasengineAgent({ webmcp: true })
```

On a page of your own, register the tools yourself:

```ts
import { registerWebMcp } from "@canvasengine/agent/webmcp"

const { supported, unregister } = await registerWebMcp()
```

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `driver` | `Driver` | The driver of the page | |
| `prefix` | `string` | `"canvasengine_"` | Put before the name of each tool |

::: warning
WebMCP is an experiment of Chrome and may change. In a browser without it, nothing is registered and `supported` is `false`.
:::
