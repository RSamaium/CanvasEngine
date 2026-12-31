const FRAME_MS = 1000 / 60;
/** Timers run at most this many times per frame, so a zero-delay loop cannot hang the page. */
const MAX_TIMERS_PER_FRAME = 10_000;

interface Timer {
  callback: (...args: any[]) => void;
  args: any[];
  due: number;
  every: number | null;
  handle?: any;
}

interface FrameRequest {
  callback: FrameRequestCallback;
  handle?: any;
}

/**
 * The time of the page. While it runs, timers behave as usual. Once paused,
 * `Date`, `performance.now()`, `setTimeout`, `setInterval` and
 * `requestAnimationFrame` stand still until `step()` moves them, so the same
 * steps always give the same result.
 *
 * Only what is scheduled after `install()` can be paused.
 */
export class Clock {
  /** Frames played with `step()` since the page was loaded. */
  frame = 0;

  private installed = false;
  private isPaused = false;
  private frozenAt = 0;
  private offset = 0;
  private nextId = 1_000_000_000;
  private timers = new Map<number, Timer>();
  private frames = new Map<number, FrameRequest>();
  private channel: MessageChannel | null = null;
  private real!: {
    now: () => number;
    dateNow: () => number;
    Date: DateConstructor;
    setTimeout: typeof globalThis.setTimeout;
    clearTimeout: typeof globalThis.clearTimeout;
    requestFrame: (callback: FrameRequestCallback) => any;
    cancelFrame: (handle: any) => void;
  };

  get paused() {
    return this.isPaused;
  }

  /** Tells if the page waits for a timer or a frame. */
  get isAwaited() {
    return this.timers.size > 0 || this.frames.size > 0;
  }

  /** Current time of the page in milliseconds, on the scale of `performance.now()`. */
  now(): number {
    return this.isPaused ? this.frozenAt : this.real.now() + this.offset;
  }

  install() {
    if (this.installed) return;
    this.installed = true;

    const target = globalThis as any;
    const RealDate = target.Date as DateConstructor;
    const realNow = target.performance.now.bind(target.performance);
    const realSetTimeout = target.setTimeout.bind(target);
    const realClearTimeout = target.clearTimeout.bind(target);
    this.real = {
      now: realNow,
      dateNow: RealDate.now.bind(RealDate),
      Date: RealDate,
      setTimeout: realSetTimeout,
      clearTimeout: realClearTimeout,
      requestFrame: target.requestAnimationFrame?.bind(target)
        ?? ((callback: FrameRequestCallback) => realSetTimeout(() => callback(realNow()), FRAME_MS)),
      cancelFrame: target.cancelAnimationFrame?.bind(target) ?? realClearTimeout,
    };

    const dateOrigin = this.real.dateNow() - realNow();
    const dateNow = () => Math.floor(this.now() + dateOrigin);
    // Not a class: Date() without new is a valid call, which returns a text
    const PageDate: any = function (...args: any[]) {
      if (!new.target) return new RealDate(dateNow()).toString();
      return Reflect.construct(RealDate, args.length ? args : [dateNow()], new.target);
    };
    // The same prototype, so that a date made by the browser is still an instance of Date
    PageDate.prototype = RealDate.prototype;
    RealDate.prototype.constructor = PageDate;
    PageDate.now = dateNow;
    target.Date = Object.setPrototypeOf(PageDate, RealDate);
    target.performance.now = () => this.now();

    const addTimer = (callback: any, delay: number, args: any[], repeat: boolean) => {
      const wait = Math.max(Number(delay) || 0, repeat ? 1 : 0);
      const id = this.nextId++;
      const timer: Timer = { callback, args, due: this.now() + wait, every: repeat ? wait : null };
      this.timers.set(id, timer);
      if (!this.isPaused) this.arm(id, timer);
      return id;
    };
    const removeTimer = (id: any) => {
      const timer = this.timers.get(id);
      if (!timer) return realClearTimeout(id);
      realClearTimeout(timer.handle);
      this.timers.delete(id);
    };
    target.setTimeout = (callback: any, delay = 0, ...args: any[]) =>
      typeof callback === "function" ? addTimer(callback, delay, args, false) : realSetTimeout(callback, delay);
    target.setInterval = (callback: any, delay = 0, ...args: any[]) => addTimer(callback, delay, args, true);
    target.clearTimeout = removeTimer;
    target.clearInterval = removeTimer;

    target.requestAnimationFrame = (callback: FrameRequestCallback) => {
      const id = this.nextId++;
      const request: FrameRequest = { callback };
      this.frames.set(id, request);
      if (!this.isPaused) this.armFrame(id, request);
      return id;
    };
    target.cancelAnimationFrame = (id: any) => {
      const request = this.frames.get(id);
      if (!request) return this.real.cancelFrame(id);
      this.real.cancelFrame(request.handle);
      this.frames.delete(id);
    };
  }

  pause() {
    if (this.isPaused) return;
    this.frozenAt = this.now();
    this.isPaused = true;
    this.timers.forEach((timer) => this.real.clearTimeout(timer.handle));
    this.frames.forEach((request) => this.real.cancelFrame(request.handle));
  }

  resume() {
    if (!this.isPaused) return;
    this.offset = this.frozenAt - this.real.now();
    this.isPaused = false;
    this.timers.forEach((timer, id) => this.arm(id, timer));
    this.frames.forEach((request, id) => this.armFrame(id, request));
  }

  /** Pauses the time if needed, then plays one frame of 1/60 s. */
  async step() {
    this.pause();
    const target = this.frozenAt + FRAME_MS;

    for (let count = 0; count < MAX_TIMERS_PER_FRAME; count++) {
      const next = this.nextTimer(target);
      if (!next) break;
      const [id, timer] = next;
      this.frozenAt = Math.max(this.frozenAt, timer.due);
      if (timer.every === null) this.timers.delete(id);
      else timer.due += timer.every;
      this.call(timer.callback, timer.args);
      await Promise.resolve();
    }

    this.frozenAt = target;
    this.frame++;
    const requests = [...this.frames];
    for (const [id, request] of requests) {
      // An earlier callback of this frame may have cancelled it
      if (!this.frames.delete(id)) continue;
      this.call(request.callback, [target]);
    }
    await this.flush();
  }

  /** Waits in real time, whether the clock is paused or not. */
  sleep(ms: number): Promise<void> {
    return new Promise((resolve) => this.real.setTimeout(resolve, ms));
  }

  /** Real time in milliseconds, never paused. */
  realNow(): number {
    return this.real.now();
  }

  /** Lets pending promises finish. A message is not a timer, so it is never paused. */
  private flush(): Promise<void> {
    if (typeof MessageChannel === "undefined") return this.sleep(0);
    this.channel ??= new MessageChannel();
    const { port1, port2 } = this.channel;
    return new Promise((resolve) => {
      port1.onmessage = () => {
        port1.onmessage = null;
        resolve();
      };
      port2.postMessage(null);
    });
  }

  private nextTimer(limit: number): [number, Timer] | null {
    let found: [number, Timer] | null = null;
    for (const entry of this.timers) {
      if (entry[1].due <= limit && (!found || entry[1].due < found[1].due)) found = entry;
    }
    return found;
  }

  private arm(id: number, timer: Timer) {
    timer.handle = this.real.setTimeout(() => {
      if (timer.every === null) {
        this.timers.delete(id);
      } else {
        timer.due = Math.max(timer.due + timer.every, this.now());
        this.arm(id, timer);
      }
      timer.callback(...timer.args);
    }, Math.max(0, timer.due - this.now()));
  }

  private armFrame(id: number, request: FrameRequest) {
    request.handle = this.real.requestFrame((timestamp) => {
      this.frames.delete(id);
      request.callback(timestamp + this.offset);
    });
  }

  /** A failing callback is reported like the browser does, and does not stop the frame. */
  private call(callback: (...args: any[]) => void, args: any[]) {
    try {
      callback(...args);
    } catch (error) {
      if (typeof reportError === "function") reportError(error);
      else console.error(error);
    }
  }
}
