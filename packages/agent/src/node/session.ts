import { randomUUID } from "node:crypto";
import { rmSync } from "node:fs";
import path from "node:path";
import { createLogger, createServer, type ViteDevServer } from "vite";
import canvasengineAgent, { readPageScript, resolveComponent } from "../vite";
import { BOOT_KEY, PAGE_KEY, RUNNER_PATH, type BootOptions } from "../protocol";
import type { LogEntry } from "../driver";
import type { AgentToolName } from "../tools";
import { Browser, TimeoutError } from "./chrome";
import { writeTest, type PlayedGame, type PlayedStep, type TestOptions } from "./export";

export interface SessionOptions {
  /** Folder of the project, with its Vite configuration. Default: the current one. */
  root?: string;
  /** Shows the browser window. Default: false. */
  headed?: boolean;
  /**
   * Draws with the graphics card of the computer, for heavy shaders or WebGPU. The pixels then depend on the
   * computer. Without a graphics card, the processor draws as usual. Default: false.
   */
  gpu?: boolean;
  /** Size of the page. Default: 1280 x 720. */
  width?: number;
  height?: number;
  /** Longest time a call can take before the game is considered stuck, in milliseconds. Default: 60000. */
  timeout?: number;
}

export interface RunOptions {
  /** Path of a `.ce` file, to show it alone. */
  component?: string;
  /** Props of the component. Only the ones given here can change later. */
  props?: Record<string, any>;
  /** Page of the project to open, instead of a component. Default: `/`. */
  page?: string;
  /** Gives the page a touch screen, for a game that shows its joystick only on a phone. Default: false. */
  touch?: boolean;
  /** Makes `Math.random()` always give the same numbers. Default: 1. */
  seed?: number;
}

/** The names of the programs that replace a graphics card, in Chrome, Mesa and Windows. */
const isSoftware = (graphics?: string) => /swiftshader|llvmpipe|softpipe|basic render/i.test(graphics ?? "");

/**
 * Starts the project on a dev server of its own, opens it in a browser of its
 * own, and sends the calls to the page.
 */
export class AgentSession {
  readonly root: string;
  private callTimeout: number;
  /** Two servers that share a cache break each other, and tests run several at once. */
  private cacheDir: string;
  private server: Promise<ViteDevServer> | null = null;
  private browser: Browser | null = null;
  private serverErrors: string[] = [];
  private running = false;
  /** What was played since the last run, to play it again. */
  private played: PlayedGame | null = null;

  constructor(private options: SessionOptions = {}) {
    this.root = path.resolve(options.root ?? process.cwd());
    this.callTimeout = options.timeout ?? 60_000;
    this.cacheDir = path.join(this.root, "node_modules/.vite-canvasengine-agent", randomUUID());
  }

  /**
   * Opens a page and stops it on its first frames.
   *
   * @returns `ok: false` with the errors when the game does not start.
   */
  async run(options: RunOptions = {}): Promise<any> {
    const { component, props = {}, page = "/", touch = false, seed = 1 } = options;
    this.played = null;
    const server = await this.startServer();
    let url = page;
    if (component) {
      url = `${RUNNER_PATH}?${new URLSearchParams({
        component: resolveComponent(server.config.root, component),
        props: JSON.stringify(props),
      })}`;
    }
    const origin = server.resolvedUrls?.local[0] ?? server.resolvedUrls?.network[0];
    if (!origin) throw new Error("The dev server did not give its address.");
    const target = new URL(url, origin);
    if (target.origin !== new URL(origin).origin) throw new Error("page must be a path of the project, such as /?level=2.");

    // A slow game answers before the timeout, which is thus left to the ones that are stuck
    const boot: BootOptions = { paused: true, seed, maxDuration: this.callTimeout * 0.75, hidden: !this.options.headed };
    const script = `globalThis[${JSON.stringify(BOOT_KEY)}] = ${JSON.stringify(boot)};\n${readPageScript()}`;

    // Vite discovers the dependencies on the first load, and then needs another one
    for (let attempt = 0; ; attempt++) {
      this.running = false;
      this.serverErrors = [];
      const deps = this.depsVersion(server);
      // The file watcher may not have seen the last edit yet
      server.moduleGraph.invalidateAll();
      const browser = await this.startBrowser();
      await browser.open(target.href, script, touch);
      const started = await this.evaluate(`globalThis[${JSON.stringify(PAGE_KEY)}].start()`, 40_000);
      if (attempt < 3 && deps !== (await this.settledDepsVersion(server))) continue;

      const scene = await this.evaluate(
        `globalThis[${JSON.stringify(PAGE_KEY)}].${started.ok ? `call("inspect", {})` : "failure()"}`,
        this.callTimeout,
      );
      // Vite can also refuse a file while it prepares the dependencies: the project has no error to show for it
      const isRefused = !started.ok && !this.serverErrors.length
        && scene.errors.some(({ message }: LogEntry) => /Failed to (load|fetch)/.test(message));
      if (isRefused && attempt < 2) continue;

      this.running = started.ok;
      this.played = { run: options, steps: [] };
      const graphics = this.options.gpu && started.ok ? await this.inGame("driver.graphics") : undefined;
      return {
        ok: started.ok && !this.serverErrors.length,
        url: target.pathname + target.search,
        ...(started.problem ? { problem: started.problem } : {}),
        ...(this.serverErrors.length ? { compileErrors: this.serverErrors } : {}),
        ...(graphics ? { graphics } : {}),
        ...(isSoftware(graphics) ? { warning: "No graphics card can be used here: the processor draws the game, as without the gpu option." } : {}),
        ...scene,
      };
    }
  }

  /** Calls a tool in the page. */
  async call(name: AgentToolName, args: any = {}): Promise<any> {
    const result = await this.inGame(`call(${JSON.stringify(name)}, ${JSON.stringify(args)})`);
    if (name === "act" || name === "step" || name === "film" || (name === "state" && args.set)) this.record(name, args, result);
    return result;
  }

  /** Changes props of the component given to `run`, then plays a frame. */
  async setProps(props: Record<string, any>): Promise<any> {
    const result = await this.inGame(`setProps(${JSON.stringify(props)})`);
    this.record("set_props", { props }, result);
    return result;
  }

  /** @returns Why a condition is false now, or `null` when it is true. */
  whyNot(condition: string): Promise<string | null> {
    return this.inGame(`driver.whyNot(${JSON.stringify(condition)})`);
  }

  /** Writes a Vitest test with all that was played since the last run. */
  async exportTest({ name, expect }: Pick<TestOptions, "name" | "expect">): Promise<{ code: string; notes: string[] }> {
    const failures: string[] = [];
    for (const condition of expect) {
      const reason = await this.whyNot(condition);
      if (reason) failures.push(`The test fails for now: ${reason}`);
    }
    const { logs } = await this.inGame(`call("logs", { level: "error" })`);
    if (logs.length) failures.push(`The test fails for now: the game has errors, such as "${logs[0].message.split("\n")[0]}".`);
    const { width, height, gpu } = this.options;
    const { code, notes } = writeTest(this.played!, { name, expect, width, height, gpu });
    // Vitest usually starts where the agent does
    if (this.root !== process.cwd()) notes.push(`The test starts the game of the folder where Vitest runs: run it in ${this.root}, or give root to run.`);
    return { code, notes: [...failures, ...notes] };
  }

  private record(tool: PlayedStep["tool"], args: any, { framesLeft, reached, played }: PlayedStep["result"]) {
    this.played?.steps.push({ tool, args, result: { framesLeft, reached, played } });
  }

  /** PNG in base64 of the page, HTML included, or of the part covered by an element. */
  async screenshot(selector?: string): Promise<string> {
    let clip;
    if (selector) {
      const { elements, total } = await this.call("inspect", { selector });
      if (total > 1) throw new Error(`"${selector}" matches ${total} elements. Use a ref, or add [0].`);
      const canvas = await this.inGame(`driver.app.canvas.getBoundingClientRect().toJSON()`);
      const screen = await this.inGame(`driver.app.screen.width`);
      const ratio = canvas.width / screen || 1;
      const { box } = elements[0];
      clip = {
        x: canvas.x + box.x * ratio,
        y: canvas.y + box.y * ratio,
        width: Math.max(1, box.width * ratio),
        height: Math.max(1, box.height * ratio),
      };
    }
    // Checks that a game is there, and draws its last state
    await this.inGame(`driver.screenshot() && null`);
    return this.browser!.screenshot(clip);
  }

  /** Closes the browser and the dev server. */
  async stop() {
    this.running = false;
    const { browser, server } = this;
    this.browser = null;
    this.server = null;
    await browser?.close();
    await (await server?.catch(() => null))?.close();
    process.off("exit", this.removeCache);
    this.removeCache();
  }

  private removeCache = () => rmSync(this.cacheDir, { recursive: true, force: true });

  /** Names replaced by Vite, which are not missing variables. */
  async getDefinedNames(): Promise<string[]> {
    const { config } = await this.startServer();
    return Object.keys(config.define ?? {}).map((name) => name.split(".")[0]);
  }

  private async inGame(expression: string): Promise<any> {
    if (!this.running) throw new Error("No game is running. Call run first.");
    return this.evaluate(`globalThis[${JSON.stringify(PAGE_KEY)}].${expression}`, this.callTimeout);
  }

  private async evaluate(expression: string, timeout: number): Promise<any> {
    try {
      return await this.browser!.evaluate(expression, timeout);
    } catch (error) {
      if (!(error instanceof TimeoutError) && !this.browser?.closed) throw error;
      // The page cannot answer any more, so nothing but a new browser can help
      const { browser } = this;
      this.browser = null;
      this.running = false;
      await browser?.close();
      throw new Error(
        error instanceof TimeoutError
          ? `The game did not answer for ${timeout / 1000} s: look for an infinite loop. It was stopped, call run again.`
          : "The browser was closed. Call run again.",
      );
    }
  }

  private async startBrowser(): Promise<Browser> {
    if (this.browser && !this.browser.closed) return this.browser;
    const { headed, gpu, width = 1280, height = 720 } = this.options;
    return (this.browser = await Browser.launch({ headed, gpu, width, height }));
  }

  private startServer(): Promise<ViteDevServer> {
    this.server ??= this.createServer().catch((error) => {
      this.server = null;
      throw error;
    });
    return this.server;
  }

  private depsVersion(server: ViteDevServer): string | undefined {
    return server.environments.client.depsOptimizer?.metadata.browserHash;
  }

  /** Waits until Vite has prepared the dependencies the page made it discover. */
  private async settledDepsVersion(server: ViteDevServer): Promise<string | undefined> {
    const optimizer = server.environments.client.depsOptimizer;
    for (let count = 0; count < 200 && Object.keys(optimizer?.metadata.discovered ?? {}).length; count++) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    return this.depsVersion(server);
  }

  private async createServer(): Promise<ViteDevServer> {
    // Standard output belongs to the MCP protocol, so nothing is printed there
    const logger = createLogger("info");
    const clean = (message: string) => message.replace(/\x1b\[\d+m/g, "");
    logger.info = logger.warn = logger.warnOnce = () => {};
    logger.error = (message) => {
      // The same error comes twice, before and after the page asks for the file
      const text = clean(message).split(/\n\s+at /)[0].replace(/^(Pre-transform|Internal server) error: /, "").trim();
      if (!this.serverErrors.includes(text)) this.serverErrors.push(text);
    };

    const server = await createServer({
      root: this.root,
      customLogger: logger,
      clearScreen: false,
      cacheDir: this.cacheDir,
      plugins: [canvasengineAgent()],
      // The errors of the page are read in the page: forwarded, they would look like errors of the compilation
      server: { port: 5273, strictPort: false, open: false, hmr: false, forwardConsole: false },
    });
    process.once("exit", this.removeCache);
    await server.listen();
    return server;
  }
}
