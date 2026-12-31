import type { Clock } from "./clock";

/** The functions of WebGL that draw, or copy what is drawn. */
const DRAWS = [
  "drawArrays", "drawElements", "drawArraysInstanced", "drawElementsInstanced", "drawRangeElements",
  "clear", "clearBufferfv", "clearBufferiv", "clearBufferuiv", "clearBufferfi", "blitFramebuffer", "copyTexSubImage2D",
];
/** How late the drawing can be, in milliseconds and in frames. */
const MAX_DELAY = 200;
const MAX_FRAMES = 32;

/** An element drawn with filters. `input` is its texture, when nothing has to be drawn in it. */
interface Filtered {
  filters: any[];
  input: any;
  output: any;
  isForgetful: boolean;
}

/**
 * What a canvas draws while the driver plays. The page only sends its commands, and goes on: without a limit, a heavy
 * drawing would hold the next call until all the frames that are late are drawn.
 */
export class Drawing {
  /**
   * Nobody sees the next frames: what only goes to the screen is not drawn. The rest of the render is done, and
   * so are the textures of the game, as a later frame can use them. With WebGPU, all is drawn.
   */
  isHidden = false;

  private renderer: any;
  /** Whether the draws go to the screen, and not to a texture. */
  private isScreen = false;
  /** Whether a frame can show what an earlier one has drawn, or goes to other canvases. */
  private isScreenKept = false;
  /** The textures given to filters whose result goes to the screen. */
  private lost = new Set<any>();
  /** The filters that write in no texture of their own, from what they did the last time. */
  private forgetful = new WeakSet<any>();
  private filtered: Filtered[] = [];
  private filtering: Filtered | null = null;

  /** Whether the frame has sent something to draw. */
  private hasDrawn = false;
  private framesSent = 0;
  private framesAllowed = 1;
  private isFinished: (() => boolean) | null = null;

  constructor(app: any) {
    this.renderer = app.renderer;
    const { gl, context } = this.renderer;
    if (!gl) return;
    this.isScreenKept = Boolean(gl.getContextAttributes()?.preserveDrawingBuffer || context?.multiView);
    this.followDraws(gl);
    this.followFilters();
    this.followReaders(app.canvas);
  }

  private followDraws(gl: any) {
    const { bindFramebuffer } = gl;
    this.isScreen = gl.getParameter(gl.FRAMEBUFFER_BINDING) === null;
    gl.bindFramebuffer = (target: number, framebuffer: any) => {
      if (target !== gl.READ_FRAMEBUFFER) this.isScreen = !framebuffer;
      bindFramebuffer.call(gl, target, framebuffer);
    };
    for (const name of DRAWS) {
      const draw = gl[name];
      if (!draw) continue;
      gl[name] = (...args: any[]) => {
        if (this.filtering && this.isOwned) this.filtering.isForgetful = false;
        if (this.isLost) return;
        this.hasDrawn = true;
        draw.apply(gl, args);
      };
    }
  }

  /** Whether what is drawn now would only be seen on the screen, by nobody. */
  private get isLost(): boolean {
    if (!this.isHidden || this.isScreenKept) return false;
    return this.isScreen || this.lost.has(this.renderer.renderTarget.renderTarget) || Boolean(this.filtering?.input && !this.isOwned);
  }

  /** Whether a filter draws in a texture of its own, which it may read in the next frame. */
  private get isOwned(): boolean {
    const { renderTarget, renderSurface } = this.renderer.renderTarget;
    // The steps of a filter use textures lent by PixiJS
    return !this.isScreen && renderTarget !== this.filtering!.output && !/^texturePool_/.test(renderSurface?.label);
  }

  /**
   * A filter first draws its element in a texture, which is useless when the result is. The first time, it is drawn
   * anyway, to see whether the filter remembers something: it then needs its element in each frame.
   */
  private followFilters() {
    const { filter, renderTarget } = this.renderer;
    if (!filter?.push || !filter.pop) return;
    const { push, pop } = filter;
    filter.push = (instruction: any) => {
      const { filters } = instruction.filterEffect;
      const isLost = this.isLost && filters.every((item: any) => this.forgetful.has(item));
      const output = renderTarget.renderTarget;
      push.call(filter, instruction);
      // The same one when all the filters are disabled
      const input = isLost && renderTarget.renderTarget !== output ? renderTarget.renderTarget : null;
      if (input) this.lost.add(input);
      this.filtered.push({ filters, input, output, isForgetful: true });
    };
    filter.pop = () => {
      const current = (this.filtering = this.filtered.pop() ?? null);
      pop.call(filter);
      this.filtering = null;
      if (!current) return;
      this.lost.delete(current.input);
      current.filters.forEach((item) => this.forgetful[current.isForgetful ? "add" : "delete"](item));
    };
  }

  /** A game can take a picture of its own canvas: the last render is then done again, this time drawn. */
  private followReaders(canvas: HTMLCanvasElement) {
    const follow = (owner: any, name: string, isReader: (source: any) => boolean) => {
      const read = owner[name];
      if (!read) return;
      const beforeRead = (source: any) => {
        if (!this.isHidden || !isReader(source)) return;
        this.isHidden = false;
        this.renderer.render(this.renderer.lastObjectRendered);
        this.isHidden = true;
      };
      owner[name] = function (this: any, ...args: any[]) {
        beforeRead(args[0]);
        return read.apply(this, args);
      };
    };
    follow(canvas, "toDataURL", () => true);
    follow(canvas, "toBlob", () => true);
    follow(CanvasRenderingContext2D.prototype, "drawImage", (source) => source === canvas);
    follow(globalThis, "createImageBitmap", (source) => source === canvas);
  }

  /**
   * To call after each frame: waits when the drawing is too late. A frame that has drawn nothing costs nothing.
   *
   * @param isLate - Whether to stop waiting.
   */
  async catchUp(clock: Clock, isLate: () => boolean) {
    const { gl, gpu } = this.renderer;
    if (!this.hasDrawn && !gpu) return;
    this.hasDrawn = false;
    if (++this.framesSent < this.framesAllowed) return;
    this.isFinished ??= gpu ? watchGpu(gpu.device) : watchGl(gl);
    if (!this.isFinished) return;
    const start = clock.realNow();
    do {
      if (isLate()) return;
      await clock.sleep(0);
    } while (!this.isFinished());
    this.isFinished = null;
    const allowed = Math.floor((this.framesSent * MAX_DELAY) / Math.max(1, clock.realNow() - start));
    // Step by step: a frame may cost much more than the last one
    this.framesAllowed = Math.max(1, Math.min(allowed, this.framesAllowed * 2, MAX_FRAMES));
    this.framesSent = 0;
  }
}

/** Tells when all that was sent is drawn. `gl.finish()` cannot: Chrome does not wait for it. */
function watchGl(gl: any): (() => boolean) | null {
  // Not in WebGL 1
  if (!gl?.fenceSync) return null;
  const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  gl.flush();
  return () => {
    // A lost context would never answer
    if (sync && !gl.isContextLost() && gl.getSyncParameter(sync, gl.SYNC_STATUS) !== gl.SIGNALED) return false;
    gl.deleteSync(sync);
    return true;
  };
}

function watchGpu(device: any): () => boolean {
  let isFinished = false;
  const finish = () => (isFinished = true);
  device.queue.onSubmittedWorkDone().then(finish, finish);
  return () => isFinished;
}
