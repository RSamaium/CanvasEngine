import type { ActionResult, Driver, Target } from "./driver";
import { validate, type Schema } from "./schema";

/** A tool an agent can call. The same description serves MCP, WebMCP and your own agent. */
export interface AgentTool {
  name: string;
  description: string;
  inputSchema: Schema;
  /** True when the tool changes nothing. */
  readOnly: boolean;
  /**
   * Runs the tool.
   *
   * @returns Plain JSON. `screenshot` and `film` return an `image`, a PNG data URL.
   * @throws An error whose message tells the agent how to fix its call.
   */
  execute(driver: Driver, args?: any): Promise<any>;
}

const selector: Schema = {
  type: "string",
  description: "Element: #id, Tag, Tag#id, text=Play, a ref such as e12 given by inspect, or css=button for HTML. Add [0] to keep the first match.",
};

const object = (properties: Record<string, Schema> = {}, required: string[] = []): Schema => ({
  type: "object",
  properties,
  required,
  additionalProperties: false,
});

function defineTool(tool: AgentTool): AgentTool {
  return {
    ...tool,
    async execute(driver, args = {}) {
      const problem = validate(tool.inputSchema, args);
      if (problem) throw new Error(problem);
      const result = await tool.execute(driver, args);
      // Every answer carries what went wrong meanwhile, so an error cannot go unnoticed
      const errors = driver.takeNewErrors();
      return errors.length ? { ...result, errors } : result;
    },
  };
}

const withProblems = <T extends ActionResult>(driver: Driver, result: T) => {
  const problems = driver.problems();
  return problems.length ? { ...result, problems } : result;
};

const ACTIONS = [
  "press", "key_down", "key_up", "click", "hover", "drag", "wheel", "type", "tap", "pinch", "touch_down", "touch_move", "touch_up", "stick",
] as const;

export type ActionName = (typeof ACTIONS)[number];

function pointOf(args: any, name: string, x: string, y: string): Target {
  if (args[name] !== undefined) return args[name];
  if (args[x] !== undefined && args[y] !== undefined) return { x: args[x], y: args[y] };
  throw new Error(`${args.action} needs ${name}, or both ${x} and ${y}`);
}

function act(driver: Driver, args: any): Promise<ActionResult> {
  const { action, button, finger, frames, side } = args;
  // Only what was given: the others keep their default
  const options = Object.fromEntries(Object.entries({ button, finger, frames, side }).filter(([, value]) => value !== undefined));
  const needs = (name: string) => {
    if (args[name] === undefined) throw new Error(`${action} needs ${name}`);
    return args[name];
  };
  switch (action as ActionName) {
    case "press": return driver.press(needs("key"), options);
    case "key_down": return driver.keyDown(needs("key"));
    case "key_up": return driver.keyUp(needs("key"));
    case "click": return driver.click(pointOf(args, "target", "x", "y"), options);
    case "hover": return driver.hover(pointOf(args, "target", "x", "y"));
    case "drag": return driver.drag(pointOf(args, "target", "x", "y"), pointOf(args, "to", "toX", "toY"), options);
    case "wheel": return driver.wheel(pointOf(args, "target", "x", "y"), needs("deltaY"));
    case "type": return driver.type(needs("text"), args.target);
    case "tap": return driver.tap(pointOf(args, "target", "x", "y"), options);
    case "pinch": return driver.pinch(pointOf(args, "target", "x", "y"), needs("scale"), options);
    case "touch_down": return driver.touchDown(pointOf(args, "target", "x", "y"), options);
    case "touch_move": return driver.touchMove(pointOf(args, "to", "toX", "toY"), options);
    case "touch_up": return driver.touchUp(options);
    case "stick": return driver.stick({ x: needs("x"), y: needs("y") }, options);
  }
}

/** The tools that drive a game, by name. They need only the page: no Node, no server. */
export const tools = {
  inspect: defineTool({
    name: "inspect",
    description:
      "Read the scene as the engine sees it. Without selector: one line per element (ref, tag, #id, position, rectangle covered on the canvas, text, hidden, off-screen, invalid values). With selector: every detail of the elements that match, props included.",
    inputSchema: object({ selector, limit: { type: "integer", minimum: 1, maximum: 2000, description: "Most elements to list. Default 200." } }),
    readOnly: true,
    async execute(driver, { selector, limit = 200 }) {
      if (!selector) return { canvas: driver.app.screen.width + "x" + driver.app.screen.height, scene: driver.outline(limit) };
      const elements = driver.getAll(selector);
      // Lets the error name the ids that exist
      if (!elements.length) driver.get(selector);
      return { elements: elements.slice(0, Math.min(limit, 20)), total: elements.length };
    },
  }),

  act: defineTool({
    name: "act",
    description:
      "Play like a user, with a keyboard, a mouse, fingers or a gamepad: press or hold a key or a gamepad button, click, hover, drag, wheel, type in an HTML field, tap, pinch, hold fingers, or push a stick. Returns what changed in the scene. For a pointer action, also returns the element hit, with a warning when it is not the target.",
    inputSchema: object({
      action: { type: "string", enum: [...ACTIONS], description: "key_down holds a key until key_up; press holds it for `frames`. touch_down holds a finger, touch_move slides it to `to`, touch_up lifts it: meanwhile, tap uses another finger." },
      key: { type: "string", description: "up, down, left, right, space, enter, escape, a, 1, f1... For the gamepad: gamepad_a, _b, _x, _y, _lb, _rb, _lt, _rt, _start, _select, _up, _down, _left, _right." },
      button: { type: "string", enum: ["left", "right"], description: "For click and drag. Default left." },
      finger: { type: "integer", minimum: 1, maximum: 10, description: "For touch_down, touch_move and touch_up. Default 1." },
      side: { type: "string", enum: ["left", "right"], description: "For stick: which one. Default left." },
      target: selector,
      x: { type: "number", description: "Canvas pixels, instead of target. For stick: from -1 (left) to 1 (right)" },
      y: { type: "number", description: "For stick: from -1 (up) to 1 (down)" },
      to: { ...selector, description: "Where to drop, for drag, or where to slide the finger, for touch_move" },
      toX: { type: "number", description: "Canvas pixels, instead of to" },
      toY: { type: "number" },
      frames: { type: "integer", minimum: 1, maximum: 3600, description: "How long the key, the button or the finger is held, or the drag lasts. 60 = 1 second. Default 3, or 10 for drag, pinch and touch_move. Without it, a stick stays pushed until the next call: x 0 and y 0 release it." },
      scale: { type: "number", description: "For pinch: 2 spreads two fingers to twice their distance, 0.5 brings them together" },
      deltaY: { type: "number", description: "For wheel: positive scrolls down" },
      text: { type: "string", description: "For type" },
    }, ["action"]),
    readOnly: false,
    execute: async (driver, args) => withProblems(driver, await act(driver, args)),
  }),

  step: defineTool({
    name: "step",
    description:
      "Move the time of the game by a number of frames (60 = 1 second), as fast as possible, then stop it. Timers, animations and Date follow. With until, stop as soon as something happens: reached tells if it did, and played after how many frames. Returns what changed in the scene, with the min and the max of a value that went further than its start and its end. The game does not move between two calls. A slow game may play fewer frames: framesLeft then tells how many to ask again.",
    inputSchema: object({
      frames: { type: "integer", minimum: 1, maximum: 36000, description: "Default 1. With until: the most frames to play, default 600." },
      until: {
        type: "string",
        description: 'One condition: "state.score > 3", "#hero.x >= 400", "#hero.visible == false", "#score.text == Game over", "#boss exists", "#boss gone", "state.lives changes". Operators: > >= < <= == !=. Properties: x, y, width, height, rotation, alpha, scale.x, scale.y, text, visible, onScreen.',
      },
    }),
    readOnly: false,
    execute: async (driver, { frames, until }) => withProblems(driver, until === undefined
      ? await driver.step(frames ?? 1)
      : await driver.stepUntil(until, frames === undefined ? {} : { frames })),
  }),

  film: defineTool({
    name: "film",
    description:
      "Play frames and see them: several views of the scene, at equal intervals, in one image. For what the other tools cannot tell: an animation, a color, particles, a shader. With a selector, follow one element, enlarged when it is small. To film an action, start it with act before (key_down, or a short press).",
    inputSchema: object({
      frames: { type: "integer", minimum: 1, maximum: 3600, description: "How long the film lasts. 60 = 1 second. Default 60." },
      shots: { type: "integer", minimum: 2, maximum: 12, description: "Number of views, the first before any frame and the last at the end. Default 6." },
      selector,
    }),
    readOnly: false,
    execute: async (driver, args) => withProblems(driver, await driver.film(args)),
  }),

  state: defineTool({
    name: "state",
    description:
      "Read the values the game shares with expose({ score }), or change some with `set` to reach a situation quickly, for example { \"lives\": 1 }.",
    inputSchema: object({ set: { type: "object", description: "Values to change, by name" } }),
    readOnly: false,
    async execute(driver, { set }) {
      if (!set) return { state: driver.getState() };
      const result = await driver.setState(set);
      return { ...withProblems(driver, result), state: driver.getState() };
    },
  }),

  screenshot: defineTool({
    name: "screenshot",
    description: "See the game as an image: the whole canvas, or the part covered by one element. Prefer inspect for positions and texts.",
    inputSchema: object({ selector }),
    readOnly: true,
    execute: async (driver, { selector }) => ({ image: driver.screenshot(selector) }),
  }),

  logs: defineTool({
    name: "logs",
    description: "Read the console and the errors of the page since it was loaded. New errors are already returned by the other tools.",
    inputSchema: object({
      level: { type: "string", enum: ["error", "warn", "log"] },
      limit: { type: "integer", minimum: 1, maximum: 500, description: "Default 50, most recent last" },
    }),
    readOnly: true,
    execute: async (driver, { level, limit }) => ({ logs: driver.getLogs(level, limit) }),
  }),
} satisfies Record<string, AgentTool>;

export type AgentToolName = keyof typeof tools;
