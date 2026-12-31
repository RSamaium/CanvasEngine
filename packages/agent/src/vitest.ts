import type { ActionResult, FilmOptions, FilmResult, LogEntry, NodeDetails, PressOptions, Target } from "./driver";
import { AgentSession, type RunOptions, type SessionOptions } from "./node/session";

export type { ActionResult, FilmOptions, LogEntry, NodeDetails, PressOptions, Target } from "./driver";

export interface GameOptions extends SessionOptions, Omit<RunOptions, "component"> {}

/** A game under test. Its time only moves when it is played. */
export class Game {
  constructor(private session: AgentSession) {}

  private act(args: Record<string, any>): Promise<ActionResult> {
    return this.play("act", args);
  }

  /** A test needs all its frames: with fewer, its result would depend on the speed of the computer. */
  private async play<T extends ActionResult>(tool: "act" | "step" | "film", args: Record<string, any>): Promise<T> {
    const result: T = await this.session.call(tool, args);
    if (result.framesLeft) throw new Error(`${result.warning} Play fewer frames at once, or give a longer timeout to run.`);
    return result;
  }

  /** Plays this number of frames, 60 per second. */
  step(frames = 1): Promise<ActionResult> {
    return this.play("step", { frames });
  }

  /**
   * Plays until a condition is met.
   *
   * @throws When the game does not reach it in this number of frames, 600 by default.
   *
   * @example
   * ```ts
   * await game.click("#play")
   * const { played } = await game.stepUntil("#enemy gone", { frames: 300 })
   * ```
   */
  async stepUntil(condition: string, { frames = 600 }: PressOptions = {}): Promise<ActionResult> {
    const result = await this.play("step", { until: condition, frames });
    if (!result.reached) throw new Error(`${result.warning} ${result.played} frames were played.`);
    return result;
  }

  /** PNG with several views of the game while it plays, to look at a movement. */
  async film({ frames, shots, selector }: FilmOptions = {}): Promise<Uint8Array> {
    const { image } = await this.play<FilmResult>("film", { frames, shots, selector });
    return Buffer.from(image.slice(image.indexOf(",") + 1), "base64");
  }

  /** Holds a key, 3 frames by default, then releases it. */
  press(key: string, { frames }: PressOptions = {}): Promise<ActionResult> {
    return this.act({ action: "press", key, frames });
  }

  keyDown(key: string): Promise<ActionResult> {
    return this.act({ action: "key_down", key });
  }

  keyUp(key: string): Promise<ActionResult> {
    return this.act({ action: "key_up", key });
  }

  click(target: Target, { frames }: PressOptions = {}): Promise<ActionResult> {
    return this.act({ action: "click", ...from(target), frames });
  }

  hover(target: Target): Promise<ActionResult> {
    return this.act({ action: "hover", ...from(target) });
  }

  drag(target: Target, to: Target, { frames }: PressOptions = {}): Promise<ActionResult> {
    const end = typeof to === "string" ? { to } : { toX: to.x, toY: to.y };
    return this.act({ action: "drag", ...from(target), ...end, frames });
  }

  wheel(target: Target, deltaY: number): Promise<ActionResult> {
    return this.act({ action: "wheel", ...from(target), deltaY });
  }

  /** Writes in an HTML field, for example `css=input`. */
  type(text: string, target?: string): Promise<ActionResult> {
    return this.act({ action: "type", text, target });
  }

  /** The only element that matches. Throws when there is none, or several. */
  async get(selector: string): Promise<NodeDetails> {
    const { elements, total } = await this.session.call("inspect", { selector });
    if (total > 1) throw new Error(`"${selector}" matches ${total} elements. Use getAll, or add [0].`);
    return elements[0];
  }

  /** The elements that match, 20 at most. */
  async getAll(selector: string): Promise<NodeDetails[]> {
    try {
      return (await this.session.call("inspect", { selector })).elements;
    } catch (error) {
      if (/^No element matches/.test((error as Error).message)) return [];
      throw error;
    }
  }

  /** What the game shares with `expose()`. */
  async state<T = Record<string, any>>(): Promise<T> {
    return (await this.session.call("state")).state;
  }

  /** Changes signals shared with `expose()`. */
  setState(values: Record<string, any>): Promise<ActionResult> {
    return this.session.call("state", { set: values });
  }

  /** Changes props given to `run`. */
  setProps(props: Record<string, any>): Promise<ActionResult> {
    return this.session.setProps(props);
  }

  async errors(): Promise<LogEntry[]> {
    return (await this.session.call("logs", { level: "error" })).logs;
  }

  /** PNG of the page, or of the part covered by an element. */
  async screenshot(selector?: string): Promise<Uint8Array> {
    return Buffer.from(await this.session.screenshot(selector), "base64");
  }

  /** Closes the browser and the dev server. */
  close(): Promise<void> {
    return this.session.stop();
  }
}

const from = (target: Target) => (typeof target === "string" ? { target } : target);

/**
 * Starts a component, or a page of the project when the path does not end
 * with `.ce`, in a real browser.
 *
 * @throws When the game does not start, with its errors.
 *
 * @example
 * ```ts
 * // @vitest-environment node
 * import { afterAll, expect, test } from "vitest"
 * import { run, type Game } from "@canvasengine/agent/vitest"
 *
 * let game: Game
 * afterAll(() => game?.close())
 *
 * test("the hero moves to the right", async () => {
 *   game = await run("src/game.ce")
 *   const { x } = await game.get("#hero")
 *   await game.press("right", { frames: 30 })
 *   expect((await game.get("#hero")).x).toBeGreaterThan(x)
 * })
 * ```
 */
export async function run(target = "/", { root, headed, width, height, timeout, ...options }: GameOptions = {}): Promise<Game> {
  const session = new AgentSession({ root, headed, width, height, timeout });
  try {
    const result = await session.run(target.endsWith(".ce") ? { ...options, component: target } : { ...options, page: target });
    if (!result.ok) {
      const errors = [result.problem, ...(result.compileErrors ?? []), ...(result.errors ?? []).map((entry: LogEntry) => entry.message)];
      throw new Error(`${target} did not start.\n${[...new Set(errors.filter(Boolean))].join("\n")}`);
    }
    return new Game(session);
  } catch (error) {
    await session.stop();
    throw error;
  }
}
