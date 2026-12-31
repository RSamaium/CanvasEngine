import { enableExpose } from "../expose";
import { Actor, type Aim, type Hit, type MouseButton, type Target } from "./act";
import { describeChanges, takeSnapshot } from "./changes";
import { Clock } from "./clock";
import { Condition, readShared } from "./condition";
import { Drawing } from "./drawing";
import { resolveButton } from "./gamepad";
import { Inspector, type NodeDetails, type Point } from "./inspect";
import { Logs, type LogEntry } from "./logs";
import { htmlOf, isDisabled } from "./page";
import { captureCanvas, composeSheet, copyCanvas, type Shot } from "./screenshot";
import { toPlain } from "./values";
import { Watcher } from "./watch";

export type { MouseButton, Target } from "./act";
export type { Box, NodeDetails, NodeInfo, Point } from "./inspect";
export type { LogEntry } from "./logs";

const REGISTRY_KEY = Symbol.for("canvasengine.canvases");
const MAX_FRAMES = 36_000;

/** What happened in the game during a call. */
export interface ActionResult {
  /** Frames played since the page was loaded. */
  frame: number;
  /** One line per element or state that is not the same as before the call. */
  changed: string[];
  /** Element that received the pointer, or `null` when nothing did. */
  hit?: string | null;
  /** What makes the action suspicious, for example an element that covers the target. */
  warning?: string;
  /** Frames that were not played, because the game is too slow to play them all in `maxDuration`. */
  framesLeft?: number;
  /** With a condition: whether the game reached it. */
  reached?: boolean;
  /** With a condition: how many frames were played. */
  played?: number;
}

/** Views of a movement, in one image. */
export interface FilmOptions {
  /** How long the film lasts. Default: 60, which is one second. */
  frames?: number;
  /** Number of views, the first before any frame and the last at the end. From 2 to 12. Default: 6. */
  shots?: number;
  /** Follows this element, instead of showing the whole canvas. */
  selector?: string;
}

export interface FilmResult extends ActionResult {
  /** PNG data URL. */
  image: string;
}

export interface DriverOptions {
  /** Freezes the time as soon as a canvas is mounted, before its first frame. Default: false. */
  paused?: boolean;
  /**
   * Longest real time an action can take, in milliseconds. A slow game then plays
   * fewer frames, and the result tells how many are left. Default: no limit.
   */
  maxDuration?: number;
  /**
   * Nobody watches the page: the frames are played without being drawn on the screen, which is much faster with heavy
   * shaders. `screenshot` and `film` still draw what they show. Default: false.
   */
  hidden?: boolean;
}

/** Where a press or a click happens, and how long it lasts. */
export interface PressOptions {
  /** Frames the key or the button stays down. Default: 3. */
  frames?: number;
}

export interface ClickOptions extends PressOptions {
  /** Default: `"left"`. */
  button?: MouseButton;
}

export interface TouchOptions {
  /** Number of the finger, to use several at once. Default: 1. */
  finger?: number;
}

export interface StickOptions {
  /** Default: `"left"`. */
  side?: "left" | "right";
  /** How long the stick is pushed. Default: until another call moves it. */
  frames?: number;
}

/**
 * The remote control of a CanvasEngine page: it reads the scene, plays like a
 * user, and moves the time. Create it before the canvas: only what is
 * scheduled afterwards can be paused.
 *
 * @example
 * ```ts
 * const driver = createDriver()
 * await bootstrapCanvas(root, App)
 *
 * driver.pause()
 * await driver.press("right", { frames: 30 })
 * driver.get("#hero").x
 * ```
 */
export class Driver {
  private clock = new Clock();
  private logs = new Logs();
  private inspector = new Inspector(() => this.app);
  private actor = new Actor(() => this.app, this.inspector);
  private state = enableExpose();
  private loading = 0;
  private maxDuration: number;
  private deadline = Infinity;
  private framesLeft = 0;
  private watcher: Watcher | null = null;
  private hidden: boolean;
  private drawings = new WeakMap<object, Drawing>();

  constructor({ paused = false, maxDuration = Infinity, hidden = false }: DriverOptions = {}) {
    this.maxDuration = maxDuration;
    this.hidden = hidden;
    this.clock.install();
    this.logs.install();
    this.trackFetch();
    if (paused) this.registry.listeners.add(() => this.clock.pause());
  }

  /** The Pixi application of the last mounted canvas. */
  get app(): any {
    const canvas = [...this.registry.canvases].pop();
    if (!canvas) throw new Error("No CanvasEngine canvas is mounted on the page.");
    return canvas.app;
  }

  get hasCanvas(): boolean {
    return this.registry.canvases.size > 0;
  }

  /** What draws the game: WebGL or WebGPU, and the name of the graphics card, or of the program that replaces it. */
  get graphics(): string {
    const { gl, gpu } = this.app.renderer;
    if (gpu) {
      // Not in Chrome before 127
      const { vendor, architecture, description } = gpu.adapter.info ?? {};
      return `WebGPU: ${[vendor, architecture, description].filter(Boolean).join(" ")}`;
    }
    if (!gl) return "Canvas 2D";
    const names = gl.getExtension("WEBGL_debug_renderer_info");
    return `WebGL: ${gl.getParameter(names ? names.UNMASKED_RENDERER_WEBGL : gl.RENDERER)}`;
  }

  get paused(): boolean {
    return this.clock.paused;
  }

  pause() {
    this.clock.pause();
  }

  resume() {
    this.clock.resume();
  }

  /** The scene as text, one line per element. */
  outline(maxNodes = 200): string {
    return this.inspector.outline(maxNodes);
  }

  /** Everything known of one element, its props included. */
  get(selector: string): NodeDetails {
    return this.inspector.details(this.inspector.findOne(selector));
  }

  /** Every element that matches, or an empty list. */
  getAll(selector: string): NodeDetails[] {
    return this.inspector.find(selector).map((node) => this.inspector.details(node));
  }

  /** Impossible values in the scene, such as a position that is not a number. */
  problems(): string[] {
    return this.inspector.problems();
  }

  /** Pauses the time and plays this number of frames, 60 per second. */
  async step(frames = 1): Promise<ActionResult> {
    checkFrames(frames);
    this.clock.pause();
    return this.observe(() => this.play(frames));
  }

  /**
   * Pauses the time and plays until a condition is met, for a number of frames at most.
   *
   * @param condition - `state.score > 3`, `#hero.x >= 400`, `#boss exists`, `#boss gone` or `state.lives changes`.
   *
   * @example
   * ```ts
   * driver.keyDown("right")
   * await driver.stepUntil("#hero.x >= 400")
   * driver.keyUp("right")
   * ```
   */
  async stepUntil(condition: string, { frames = 600 }: PressOptions = {}): Promise<ActionResult> {
    checkFrames(frames);
    this.clock.pause();
    const goal = new Condition(condition, this.inspector, this.state);
    const firstFrame = this.clock.frame;
    let reached = goal.isMet();
    const isAlreadyMet = reached;
    const result = await this.observe(async () => {
      if (!reached) await this.play(frames, () => (reached = goal.isMet()));
    });
    const warning = joinTexts(
      isAlreadyMet && `"${condition}" is already true: nothing was played.`,
      !reached && goal.explain(),
      result.warning,
    );
    return { ...result, reached, played: this.clock.frame - firstFrame, ...(warning ? { warning } : {}) };
  }

  /**
   * Verifies a condition now, without playing.
   *
   * @param condition - Written as for `stepUntil`: `state.score == 1`, `#coin.visible == false`, `#boss gone`.
   * @returns Why it is false, or `null` when it is true.
   */
  whyNot(condition: string): string | null {
    if (/\schanges\s*$/.test(condition)) throw new Error(`"${condition}" needs time: use it to wait, not to verify.`);
    const goal = new Condition(condition, this.inspector, this.state);
    return goal.isMet() ? null : goal.explain("is false");
  }

  /**
   * Pauses the time, plays, and returns several views of the scene in one image: what a movement, a color or a shader
   * looks like. HTML elements placed over the canvas are not in it.
   */
  async film({ frames = 60, shots = 6, selector }: FilmOptions = {}): Promise<FilmResult> {
    checkFrames(frames);
    if (!Number.isInteger(shots) || shots < 2 || shots > 12) throw new Error("shots must be a whole number from 2 to 12.");
    const target = selector === undefined ? null : this.findDrawn(selector);
    this.clock.pause();

    const firstFrame = this.clock.frame;
    const views: Shot[] = [];
    const shoot = () => {
      const label = `frame ${this.clock.frame} (+${this.clock.frame - firstFrame})`;
      views.push(target ? this.shootElement(target, label) : { image: copyCanvas(this.app), label });
    };
    const result = await this.observe(async () => {
      shoot();
      const steps = Math.min(shots - 1, frames);
      let played = 0;
      for (let index = 1; index <= steps; index++) {
        const next = Math.round((frames * index) / steps);
        await this.play(next - played);
        played = next;
        shoot();
        if (this.framesLeft) {
          this.framesLeft += frames - played;
          break;
        }
      }
    });
    return { image: composeSheet(views), ...result };
  }

  /** An element drawn on the canvas, as the HTML is not in its images. */
  private findDrawn(selector: string): any {
    const node = this.inspector.findOne(selector);
    if (htmlOf(node)) throw new Error(`${this.inspector.label(node)} is HTML, and this image shows only the canvas.`);
    return node;
  }

  /** The element with some space around, to see what it touches. */
  private shootElement(node: any, label: string): Shot {
    if (!this.inspector.nodes().some((item) => item.node === node)) return { image: null, label: `${label} removed` };
    const { box, visible, onScreen } = this.inspector.info(node);
    if (!(box.width > 0 && box.height > 0)) return { image: null, label: `${label} empty` };
    if (!onScreen) return { image: null, label: `${label} off-screen` };
    const margin = Math.max(8, Math.max(box.width, box.height) / 4);
    const { screen } = this.inspector;
    // A map can be much larger than the canvas
    const x = Math.max(0, box.x - margin);
    const y = Math.max(0, box.y - margin);
    const image = copyCanvas(this.app, {
      x,
      y,
      width: Math.min(screen.width, box.x + box.width + margin) - x,
      height: Math.min(screen.height, box.y + box.height + margin) - y,
    });
    return { image, label: visible ? label : `${label} hidden` };
  }

  /** Holds a key, or a button of the gamepad such as `gamepad_a`, for some frames, then releases it. */
  async press(key: string, { frames = 3 }: PressOptions = {}): Promise<ActionResult> {
    const result = await this.observe(async () => {
      this.actor.key(key, "keydown");
      await this.wait(frames);
      this.actor.key(key, "keyup");
      await this.wait(1);
    });
    return resolveButton(key) === null ? result : this.withGamepadWarning(result);
  }

  /**
   * Pushes a stick of the gamepad.
   *
   * @param position - From -1 to 1 on each axis, `y` to the bottom. `{ x: 0, y: 0 }` releases the stick.
   *
   * @example
   * ```ts
   * await driver.stick({ x: 1, y: 0 }, { frames: 30 })
   * ```
   */
  async stick({ x, y }: Point, { side = "left", frames }: StickOptions = {}): Promise<ActionResult> {
    return this.withGamepadWarning(await this.observe(async () => {
      const { gamepad } = this.actor;
      gamepad.setStick(side, { x, y });
      await this.wait(frames ?? 1);
      if (frames === undefined) return;
      gamepad.setStick(side, { x: 0, y: 0 });
      await this.wait(1);
    }));
  }

  private withGamepadWarning(result: ActionResult): ActionResult {
    const warning = joinTexts(this.actor.gamepad.explain(), result.warning);
    return warning ? { ...result, warning } : result;
  }

  /** Holds a key until `keyUp`, to combine it with other actions. */
  keyDown(key: string): Promise<ActionResult> {
    return this.observe(() => this.actor.key(key, "keydown"));
  }

  keyUp(key: string): Promise<ActionResult> {
    return this.observe(() => this.actor.key(key, "keyup"));
  }

  /** Writes in an HTML field: the target, or the focused one. */
  type(text: string, target?: string): Promise<ActionResult> {
    return this.observe(async () => {
      this.actor.type(text, target);
      await this.wait(1);
    });
  }

  click(target: Target, { frames = 3, button }: ClickOptions = {}): Promise<ActionResult> {
    return this.pointed(target, async (point) => {
      this.actor.down(point, button);
      await this.wait(frames);
      this.actor.up(point, button);
      await this.wait(1);
    });
  }

  /** Touches the screen with a finger for a short time, even while others are held with `touchDown`. */
  tap(target: Target, { frames = 3 }: PressOptions = {}): Promise<ActionResult> {
    const { fingers } = this.actor;
    const finger = fingers.free;
    return this.touched(target, async (point) => {
      fingers.down(finger, point);
      await this.wait(frames);
      fingers.up(finger);
      await this.wait(1);
    });
  }

  /**
   * Puts a finger on the screen until `touchUp`.
   *
   * @example
   * ```ts
   * await driver.touchDown("#joystick")
   * await driver.touchMove({ x: 160, y: 500 })
   * await driver.tap("#attack")
   * await driver.touchUp()
   * ```
   */
  touchDown(target: Target, { finger = 1 }: TouchOptions = {}): Promise<ActionResult> {
    return this.touched(target, async (point) => {
      this.actor.fingers.down(finger, point);
      await this.wait(1);
    });
  }

  /** Slides a finger that is on the screen, moving a little on each frame. */
  async touchMove(to: Target, { finger = 1, frames = 10 }: TouchOptions & PressOptions = {}): Promise<ActionResult> {
    const start = this.actor.fingers.at(finger);
    const end = this.actor.aim(to).point;
    return this.observe(() => this.glide(start, end, frames, (point) => this.actor.fingers.move(finger, point)));
  }

  /**
   * Spreads two fingers, or brings them together, around the middle of the target.
   *
   * @param scale - Distance of the fingers at the end, for 1 at the start: 2 usually zooms in, 0.5 zooms out.
   */
  pinch(target: Target, scale: number, { frames = 10 }: PressOptions = {}): Promise<ActionResult> {
    if (!(scale > 0) || scale === Infinity) throw new Error("scale must be more than 0: 2 spreads the fingers, 0.5 brings them together.");
    const { fingers } = this.actor;
    if (!fingers.isEmpty) throw new Error("A finger is already on the screen: lift it with touch_up.");
    const { width, height } = this.inspector.screen;
    const widest = Math.min(width, height) / 2;
    const distance = widest / Math.max(1, scale);
    return this.pointed(target, async (center) => {
      const place = (space: number) => [center.x - space / 2, center.x + space / 2].map((x) => ({ x, y: center.y }));
      place(distance).forEach((point, index) => fingers.down(index + 1, point));
      await this.wait(1);
      await this.glide({ x: distance, y: 0 }, { x: distance * scale, y: 0 }, frames, ({ x }) => {
        place(x).forEach((point, index) => fingers.move(index + 1, point));
      });
      fingers.up(1);
      fingers.up(2);
      await this.wait(1);
    });
  }

  async touchUp({ finger = 1 }: TouchOptions = {}): Promise<ActionResult> {
    this.actor.fingers.at(finger);
    return this.observe(async () => {
      this.actor.fingers.up(finger);
      await this.wait(1);
    });
  }

  hover(target: Target): Promise<ActionResult> {
    return this.pointed(target, async (point) => {
      this.actor.move(point);
      await this.wait(1);
    });
  }

  /** Takes the target and drops it on another one, moving a little on each frame. */
  drag(target: Target, to: Target, { frames = 10, button = "left" }: ClickOptions = {}): Promise<ActionResult> {
    const end = this.actor.aim(to).point;
    return this.pointed(target, async (start) => {
      this.actor.down(start, button);
      await this.wait(1);
      await this.glide(start, end, frames, (point) => this.actor.move(point, button));
      this.actor.up(end, button);
      await this.wait(1);
    });
  }

  private async glide(start: Point, end: Point, frames: number, move: (point: Point) => void) {
    for (let index = 1; index <= frames; index++) {
      if (this.isLate) {
        this.framesLeft += frames - index + 1;
        return;
      }
      const progress = index / frames;
      move({
        x: start.x + (end.x - start.x) * progress,
        y: start.y + (end.y - start.y) * progress,
      });
      await this.wait(1);
    }
  }

  wheel(target: Target, deltaY: number): Promise<ActionResult> {
    return this.pointed(target, async (point) => {
      this.actor.wheel(point, deltaY);
      await this.wait(1);
    });
  }

  /** Reads what the game shares with `expose()`. */
  getState(): Record<string, any> {
    return Object.fromEntries(Object.keys(this.state).map((name) => [name, toPlain(this.readState(name)) ?? null]));
  }

  private readState(name: string): unknown {
    try {
      return readShared(this.state, name);
    } catch (error) {
      return `[Error: ${(error as Error).message}]`;
    }
  }

  /** Changes signals shared with `expose()`, to reach a situation without playing up to it. */
  setState(values: Record<string, any>): Promise<ActionResult> {
    for (const name of Object.keys(values)) {
      if (!(name in this.state)) {
        const names = Object.keys(this.state).join(", ") || "none";
        throw new Error(`The game does not expose "${name}". Exposed: ${names}.`);
      }
      if (typeof this.state[name]?.set !== "function") {
        throw new Error(`"${name}" cannot be changed: it is not a writable signal.`);
      }
    }
    return this.change(() => Object.entries(values).forEach(([name, value]) => this.state[name].set(value)));
  }

  /** Runs a function that changes the game, plays a frame, and tells what it did. */
  change(action: () => void): Promise<ActionResult> {
    return this.observe(async () => {
      action();
      await this.wait(1);
    });
  }

  /** The canvas as a PNG data URL, or only the part covered by an element. */
  screenshot(selector?: string): string {
    if (!selector) return captureCanvas(this.app);
    return captureCanvas(this.app, this.inspector.info(this.findDrawn(selector)).box);
  }

  getLogs(level?: LogEntry["level"], limit?: number): LogEntry[] {
    return this.logs.all(level, limit);
  }

  /** Errors and warnings that appeared since the last time they were taken. */
  takeNewErrors(): LogEntry[] {
    return this.logs.takeUnread();
  }

  /**
   * Waits for a canvas and for its images.
   *
   * @param timeout - Real time to wait for the canvas, in milliseconds.
   * @returns What is still missing at the end, or `null` when all is ready.
   */
  async ready(timeout = 15_000): Promise<string | null> {
    const start = this.clock.realNow();
    let errorsAt = 0;
    let loadedFiles = 0;
    let quietTurns = 0;
    while (!this.hasCanvas) {
      const now = this.clock.realNow();
      // A page that failed will not mount a canvas later: no need to wait for the timeout
      if (this.logs.errorCount && !errorsAt) errorsAt = now;
      if (now - start > timeout || (errorsAt && now - errorsAt > 1500)) {
        // The engine sets it since long before it tells which canvases are mounted
        return (globalThis as any).__PIXI_STAGE__
          ? "The canvas was mounted by a version of canvasengine that is too old for @canvasengine/agent: update canvasengine."
          : "No CanvasEngine canvas was mounted on the page.";
      }
      // A game may wait for a timer before its canvas: the time then has to run until the canvas is mounted.
      // Turns are counted, not milliseconds, and any loaded file starts again: a busy machine is only slow.
      const files = performance.getEntriesByType("resource").length;
      const isQuiet = document.readyState === "complete" && files === loadedFiles && this.clock.isAwaited;
      loadedFiles = files;
      quietTurns = isQuiet ? quietTurns + 1 : 0;
      if (this.clock.paused && quietTurns > 100) this.waitForCanvasInRealTime();
      await this.clock.sleep(20);
    }
    return (await this.settle(5000)) ? null : "Some assets are still loading, or failed to load.";
  }

  private waitForCanvasInRealTime() {
    const { listeners } = this.registry;
    const pause = () => {
      listeners.delete(pause);
      this.clock.pause();
    };
    listeners.add(pause);
    this.clock.resume();
  }

  /** Waits in real time until no asset is loading. */
  private async settle(timeout: number): Promise<boolean> {
    const start = this.clock.realNow();
    let quietSince = start;
    for (;;) {
      const now = this.clock.realNow();
      if (this.isLoading()) quietSince = now;
      if (now - quietSince >= 50) return true;
      if (now - start > timeout) return false;
      await this.clock.sleep(10);
    }
  }

  private isLoading(): boolean {
    if (this.loading > 0 || this.registry.loading) return true;
    const loader = [...this.registry.canvases].pop()?.element?.props?.context?.globalLoader;
    return Boolean(loader && loader.getCompletedCount() < loader.getAssetCount());
  }

  private get registry(): { canvases: Set<any>; listeners: Set<(canvas: any) => void>; loading?: number } {
    return ((globalThis as any)[REGISTRY_KEY] ??= { canvases: new Set(), listeners: new Set() });
  }

  private get isLate(): boolean {
    return this.clock.realNow() > this.deadline;
  }

  /**
   * Plays frames of a paused game, one at least, until the action has taken too long. Assets asked by a frame are waited
   * for, so loading times do not change the result.
   *
   * @param isDone - Called after each frame, to stop before the end.
   */
  private async play(frames: number, isDone?: () => boolean) {
    let patience = 3000;
    for (let index = 0; index < frames; index++) {
      if (index > 0 && this.isLate) {
        this.framesLeft += frames - index;
        return;
      }
      await this.playFrame();
      if (patience > 0 && this.isLoading()) {
        const start = this.clock.realNow();
        await this.settle(Math.min(patience, this.deadline - start));
        patience -= this.clock.realNow() - start;
      }
      this.watcher?.look();
      if (isDone?.()) return;
    }
  }

  private async playFrame() {
    const drawings = [...this.registry.canvases].map(({ app }) => {
      if (!this.drawings.has(app)) this.drawings.set(app, new Drawing(app));
      return this.drawings.get(app)!;
    });
    // The other canvases of the page are not drawn again by a screenshot
    const last = drawings[drawings.length - 1];
    if (last) last.isHidden = this.hidden;
    await this.clock.step();
    if (last) last.isHidden = false;
    for (const drawing of drawings) await drawing.catchUp(this.clock, () => this.isLate);
  }

  private wait(frames: number): Promise<void> {
    return this.clock.paused ? this.play(frames) : this.clock.sleep((frames * 1000) / 60);
  }

  private async observe(action: () => void | Promise<void>): Promise<ActionResult> {
    const before = takeSnapshot(this.inspector, this.getState());
    const firstFrame = this.clock.frame;
    this.deadline = this.clock.realNow() + this.maxDuration;
    this.framesLeft = 0;
    const watcher = new Watcher(this.inspector, () => Object.keys(this.state), (name) => this.readState(name));
    this.watcher = watcher;
    try {
      await action();
    } finally {
      this.watcher = null;
    }
    const { framesLeft } = this;
    const { frame } = this.clock;
    const after = takeSnapshot(this.inspector, this.getState());
    const result: ActionResult = { frame, changed: describeChanges(before, after, watcher) };
    if (framesLeft) {
      const played = frame - firstFrame;
      result.framesLeft = framesLeft;
      result.warning = `The game is slow: only ${played} of ${played + framesLeft} frames were played ` +
        `in ${Math.round(this.maxDuration / 100) / 10} s.`;
    }
    return result;
  }

  private touched(target: Target, action: (point: Point) => Promise<void>): Promise<ActionResult> {
    const isAlone = this.actor.fingers.isEmpty;
    return this.pointed(target, action, ({ html }) => (html && !isAlone
      ? "With another finger on the screen, a browser sends no click to HTML, only touchstart."
      : undefined));
  }

  private async pointed(
    target: Target,
    action: (point: Point) => Promise<void>,
    explain?: (hit: Hit) => string | undefined,
  ): Promise<ActionResult> {
    const aim = this.actor.aim(target);
    const { point } = aim;
    const hit = this.actor.hit(point);
    const warning = this.explainHit(aim, hit) ?? explain?.(hit);
    const result = await this.observe(() => action(point));
    const warnings = joinTexts(warning, result.warning);
    return { ...result, hit: hit.label, ...(warnings ? { warning: warnings } : {}) };
  }

  private explainHit({ node, html, label }: Aim, hit: Hit): string | undefined {
    if (hit.html && isDisabled(hit.html)) return `${hit.label} is disabled: it does not react to the player.`;
    if (html) {
      // The event goes up from a child of the target, or the target passes it to a parent
      if (hit.html && (html.contains(hit.html) || hit.html.contains(html))) return;
    } else if (!node) {
      return;
    } else if (hit.label === null) {
      return `${label} does not react to the pointer: it has no pointer event, or its eventMode is "none".`;
    } else {
      for (let current = hit.node; current; current = current.parent) if (current === node) return;
      for (let current = node; current; current = current.parent) if (current === hit.node) return;
    }
    return `${label} did not receive the pointer: ${hit.label ?? "the canvas"} is in front of it.`;
  }

  private trackFetch() {
    const original = globalThis.fetch;
    if (!original) return;
    globalThis.fetch = async (...args: Parameters<typeof fetch>) => {
      this.loading++;
      try {
        return await original.apply(globalThis, args);
      } finally {
        this.loading--;
      }
    };
  }
}

function checkFrames(frames: number) {
  if (!Number.isInteger(frames) || frames < 1 || frames > MAX_FRAMES) {
    throw new Error(`frames must be a whole number from 1 to ${MAX_FRAMES}.`);
  }
}

const joinTexts = (...texts: Array<string | false | undefined>) => texts.filter(Boolean).join(" ");

let current: Driver | null = null;

/**
 * Returns the driver of the page, created on the first call: the time and the
 * console of a page can only be wrapped once.
 */
export function createDriver(options?: DriverOptions): Driver {
  return (current ??= new Driver(options));
}
