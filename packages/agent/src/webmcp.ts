/**
 * Offers the tools to the agent of the browser, through WebMCP.
 */
import { createDriver, type Driver } from "./driver";
import { tools } from "./tools";

export interface WebMcpOptions {
  /** Default: the driver of the page. */
  driver?: Driver;
  /** Put before the name of each tool. Default: `canvasengine_`. */
  prefix?: string;
}

/**
 * Registers the tools of CanvasEngine with `document.modelContext`.
 *
 * WebMCP is an experiment of Chrome: in the other browsers this does nothing
 * and returns `false`. Never call it in a published game, where it would let
 * any agent play and change the state.
 *
 * @returns Whether the tools were registered, and a function that removes them.
 *
 * @example
 * ```ts
 * import { registerWebMcp } from "@canvasengine/agent/webmcp"
 *
 * const { supported } = await registerWebMcp()
 * ```
 */
export async function registerWebMcp({ driver = createDriver(), prefix = "canvasengine_" }: WebMcpOptions = {}) {
  const context = (globalThis.document as any)?.modelContext ?? (globalThis.navigator as any)?.modelContext;
  if (typeof context?.registerTool !== "function") {
    return { supported: false, unregister() {} };
  }

  const controller = new AbortController();
  for (const tool of Object.values(tools)) {
    await context.registerTool({
      name: prefix + tool.name,
      description: tool.description,
      inputSchema: tool.inputSchema,
      annotations: { readOnlyHint: tool.readOnly },
      execute: (args: any) => tool.execute(driver, args ?? {}),
    }, { signal: controller.signal });
  }
  return { supported: true, unregister: () => controller.abort() };
}
