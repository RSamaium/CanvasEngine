import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import type { Readable, Writable } from "node:stream";

const INSTALLED = {
  linux: ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "microsoft-edge", "brave-browser"],
  darwin: [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
  ],
  win32: ["Google/Chrome/Application/chrome.exe", "Microsoft/Edge/Application/msedge.exe"],
} as Record<string, string[]>;

/** Browsers downloaded by Playwright, newest first. */
function playwrightBrowsers(): string[] {
  const cache = process.env.PLAYWRIGHT_BROWSERS_PATH ?? {
    linux: path.join(homedir(), ".cache/ms-playwright"),
    darwin: path.join(homedir(), "Library/Caches/ms-playwright"),
    win32: path.join(process.env.LOCALAPPDATA ?? "", "ms-playwright"),
  }[process.platform as "linux"];
  if (!cache || !existsSync(cache)) return [];
  const executables = [
    "chrome-linux64/chrome", "chrome-linux/chrome", "chrome-win64/chrome.exe", "chrome-win/chrome.exe",
    "chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing",
    "chrome-mac-x64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing",
    "chrome-mac/Chromium.app/Contents/MacOS/Chromium",
  ];
  return readdirSync(cache)
    .filter((name) => /^chromium-\d+$/.test(name))
    .sort((a, b) => Number(b.slice(9)) - Number(a.slice(9)))
    .flatMap((name) => executables.map((file) => path.join(cache, name, file)));
}

/**
 * Finds a browser based on Chromium: `CANVASENGINE_BROWSER`, an installed one,
 * then one downloaded by Playwright.
 */
export function findBrowser(): string | null {
  const chosen = process.env.CANVASENGINE_BROWSER;
  if (chosen) {
    if (!existsSync(chosen)) throw new Error(`CANVASENGINE_BROWSER does not exist: ${chosen}`);
    return chosen;
  }
  const installed = INSTALLED[process.platform] ?? [];
  const candidates = process.platform === "linux"
    ? installed.flatMap((name) => (process.env.PATH ?? "").split(path.delimiter).map((folder) => path.join(folder, name)))
    : process.platform === "win32"
      ? [process.env.PROGRAMFILES, process.env["PROGRAMFILES(X86)"], process.env.LOCALAPPDATA]
        .filter(Boolean).flatMap((folder) => installed.map((file) => path.join(folder!, file)))
      : installed;
  return [...candidates, ...playwrightBrowsers()].find((file) => existsSync(file)) ?? null;
}

export interface BrowserOptions {
  /** Shows the window. Default: false. */
  headed?: boolean;
  /** Draws with the graphics card, when there is one. Default: only with a window. */
  gpu?: boolean;
  width: number;
  height: number;
}

/** Drawn by the processor, a game has the same pixels on every computer, and needs no graphics card. */
const SOFTWARE = ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"];
const HARDWARE = [
  // Without a window, Chrome draws nothing at all unless it is asked to
  "--enable-gpu",
  // Used only when there is no graphics card
  "--enable-unsafe-swiftshader",
  // On Linux, WebGPU needs it
  ...(process.platform === "linux" ? ["--enable-features=Vulkan"] : []),
];

/** A browser of its own, with an empty profile, driven through a pipe: no port is opened. */
export class Browser {
  private nextId = 1;
  private pending = new Map<number, { resolve(value: any): void; reject(error: Error): void }>();
  private sessionId?: string;
  private scriptId?: string;
  private profile: string;
  private process: ChildProcess;
  closed = false;

  private constructor(executable: string, { headed, gpu, width, height }: BrowserOptions) {
    this.profile = mkdtempSync(path.join(tmpdir(), "canvasengine-agent-"));
    // Chromium cannot create its sandbox as root, nor in most CI containers
    const noSandbox = process.env.CI || process.getuid?.() === 0;
    this.process = spawn(executable, [
      ...(headed ? [] : ["--headless=new"]),
      ...(gpu ? HARDWARE : headed ? [] : SOFTWARE),
      ...(noSandbox ? ["--no-sandbox"] : []),
      "--remote-debugging-pipe",
      `--user-data-dir=${this.profile}`,
      `--window-size=${width},${height}`,
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-background-timer-throttling",
      "--disable-backgrounding-occluded-windows",
      "--disable-renderer-backgrounding",
      "--autoplay-policy=no-user-gesture-required",
      "--mute-audio",
      "about:blank",
    ], { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });

    this.process.on("error", (error) => this.fail(error));
    this.process.on("exit", () => this.fail(new Error("The browser was closed.")));
    process.once("exit", this.onProgramExit);
    this.listen(this.process.stdio[4] as Readable);
    // A write after the end of the browser is already reported by "exit"
    (this.process.stdio[3] as Writable).on("error", () => {});
  }

  static async launch(options: BrowserOptions): Promise<Browser> {
    const executable = findBrowser();
    if (!executable) {
      throw new Error(
        "No browser found. Install Chrome, Chromium or Edge, run `npx playwright install chromium`, " +
        "or give its path in CANVASENGINE_BROWSER.",
      );
    }
    const browser = new Browser(executable, options);
    try {
      const { targetInfos } = await browser.send("Target.getTargets", {}, 30_000);
      const { targetId } = targetInfos.find((target: any) => target.type === "page")
        ?? await browser.send("Target.createTarget", { url: "about:blank" });
      const { sessionId } = await browser.send("Target.attachToTarget", { targetId, flatten: true });
      browser.sessionId = sessionId;
      await browser.send("Page.enable");
      // Without a window, the page would not have the focus, and its fields would not send their focus events
      await browser.send("Emulation.setFocusEmulationEnabled", { enabled: true });
      if (!options.headed) {
        await browser.send("Emulation.setDeviceMetricsOverride", {
          width: options.width, height: options.height, deviceScaleFactor: 1, mobile: false,
        });
      }
      return browser;
    } catch (error) {
      await browser.close();
      throw error;
    }
  }

  /** Opens a page. The script runs in it before any other. */
  async open(url: string, script: string, hasTouchScreen = false) {
    await this.send("Emulation.setTouchEmulationEnabled", { enabled: hasTouchScreen, maxTouchPoints: 5 });
    if (this.scriptId) await this.send("Page.removeScriptToEvaluateOnNewDocument", { identifier: this.scriptId });
    this.scriptId = (await this.send("Page.addScriptToEvaluateOnNewDocument", { source: script })).identifier;
    // Changing only the hash, or reopening the same page, must reload it too
    await this.send("Page.navigate", { url: "about:blank" });
    const { errorText } = await this.send("Page.navigate", { url });
    if (errorText) throw new Error(`${url}: ${errorText}`);
  }

  /** Evaluates an expression in the page, and waits for its promise. */
  async evaluate(expression: string, timeout: number): Promise<any> {
    const { result, exceptionDetails } = await this.send(
      "Runtime.evaluate",
      { expression, awaitPromise: true, returnByValue: true, userGesture: true },
      timeout,
    );
    if (exceptionDetails) {
      const { exception, text } = exceptionDetails;
      throw new Error((exception?.description ?? exception?.value ?? text).replace(/^Error: /, "").split("\n    at ")[0]);
    }
    return result.value;
  }

  /** The page as a player sees it, HTML included. */
  async screenshot(clip?: { x: number; y: number; width: number; height: number }): Promise<string> {
    const { data } = await this.send("Page.captureScreenshot", {
      format: "png",
      ...(clip ? { clip: { ...clip, scale: 1 } } : {}),
    }, 15_000);
    return data;
  }

  async close() {
    if (!this.closed) {
      const exited = new Promise<boolean>((resolve) => this.process.once("exit", () => resolve(true)));
      const wait = (ms: number) => new Promise<boolean>((resolve) => setTimeout(() => resolve(false), ms));
      // Asked to close, the browser first ends its own processes. Killed, it leaves them writing in the profile.
      this.sessionId = undefined;
      this.send("Browser.close").catch(() => {});
      if (!(await Promise.race([exited, wait(3000)]))) {
        this.kill();
        await Promise.race([exited, wait(3000)]);
      }
    }
    process.off("exit", this.onProgramExit);
    rmSync(this.profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }

  private kill = () => {
    this.process.kill("SIGKILL");
  };

  /** Last chance when the program ends without close(). */
  private onProgramExit = () => {
    this.kill();
    try {
      rmSync(this.profile, { recursive: true, force: true });
    } catch {
      // The browser is still writing: the system will clean its temporary folder
    }
  };

  private send(method: string, params: any = {}, timeout = 10_000): Promise<any> {
    if (this.closed) return Promise.reject(new Error("The browser was closed."));
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new TimeoutError(`No answer from the page after ${timeout / 1000} s.`));
      }, timeout);
      const done = (action: (value: any) => void) => (value: any) => {
        clearTimeout(timer);
        action(value);
      };
      this.pending.set(id, { resolve: done(resolve), reject: done(reject) });
      const message = { id, method, params, ...(this.sessionId ? { sessionId: this.sessionId } : {}) };
      (this.process.stdio[3] as Writable).write(`${JSON.stringify(message)}\0`);
    });
  }

  /** Messages are separated by a null character, and may arrive in pieces. */
  private listen(output: Readable) {
    let chunks: Buffer[] = [];
    output.on("data", (chunk: Buffer) => {
      let start = 0;
      for (let end = chunk.indexOf(0); end !== -1; end = chunk.indexOf(0, start)) {
        const text = Buffer.concat([...chunks, chunk.subarray(start, end)]).toString("utf8");
        chunks = [];
        start = end + 1;
        this.receive(JSON.parse(text));
      }
      chunks.push(chunk.subarray(start));
    });
  }

  private receive({ id, result, error }: any) {
    const request = this.pending.get(id);
    if (!request) return;
    this.pending.delete(id);
    if (error) request.reject(new Error(error.message));
    else request.resolve(result);
  }

  private fail(error: Error) {
    this.closed = true;
    this.pending.forEach(({ reject }) => reject(error));
    this.pending.clear();
  }
}

export class TimeoutError extends Error {}
