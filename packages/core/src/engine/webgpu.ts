import { Application, DOMAdapter, RendererType, type ApplicationOptions } from "pixi.js";

/** GPUTextureUsage.COPY_SRC | GPUTextureUsage.COPY_DST */
const COPY = 0x01 | 0x02;

/**
 * Creates the application of Pixi. When WebGPU is announced by the browser but cannot start, WebGL is used.
 */
export async function createApplication(options: Partial<ApplicationOptions>): Promise<Application> {
  const app = new Application();
  const { preference } = options;
  const first = Array.isArray(preference) ? preference[0] : preference;
  try {
    await app.init(options);
  } catch (error) {
    if (first !== "webgpu") throw error;
    console.warn("[CanvasEngine] WebGPU cannot start, WebGL is used instead.", error);
    const fallback = new Application();
    await fallback.init({ ...options, preference: "webgl" });
    return fallback;
  }
  if (app.renderer?.type === RendererType.WEBGPU) adaptWebGPU(app.renderer);
  return app;
}

/** What Pixi needs for the engine to work the same with WebGPU. */
export function adaptWebGPU(renderer: any) {
  readTexturesInTheirFormat(renderer);
  warnAboutWebGLFilters(renderer);
}

/**
 * Pixi reads a texture through a canvas in the format preferred by the device. The copy fails when it is not the format
 * of the texture, on Linux and Android for example.
 */
function readTexturesInTheirFormat(renderer: any) {
  const system = renderer.texture;
  const original = system.generateCanvas.bind(system);
  system.generateCanvas = (texture: any) => {
    const { format, pixelWidth, pixelHeight } = texture.source;
    if (format !== "bgra8unorm" && format !== "rgba8unorm") return original(texture);
    const { device } = renderer.gpu;
    const canvas = DOMAdapter.get().createCanvas(pixelWidth, pixelHeight) as any;
    const context = canvas.getContext("webgpu");
    context.configure({ device, usage: COPY, format, alphaMode: "premultiplied" });
    const encoder = device.createCommandEncoder();
    encoder.copyTextureToTexture(
      { texture: system.getGpuSource(texture.source), origin: { x: 0, y: 0 } },
      { texture: context.getCurrentTexture() },
      { width: pixelWidth, height: pixelHeight },
    );
    device.queue.submit([encoder.finish()]);
    return canvas;
  };
}

/** Pixi skips a filter without WebGPU program and says nothing. */
function warnAboutWebGLFilters(renderer: any) {
  const system = renderer.filter;
  const push = system.push.bind(system);
  const known = new WeakSet<object>();
  system.push = (instruction: any) => {
    for (const filter of instruction.filterEffect.filters) {
      if (filter.gpuProgram || !filter.glProgram || known.has(filter.glProgram)) continue;
      known.add(filter.glProgram);
      const name = /#define SHADER_NAME (\S+)/.exec(filter.glProgram.fragment)?.[1] ?? filter.constructor.name;
      console.warn(
        `[CanvasEngine] The filter "${name}" is written for WebGL only: it is not shown with WebGPU. ` +
          "Remove `preference: 'webgpu'`, or give a WebGPU program to the filter.",
      );
    }
    push(instruction);
  };
}
