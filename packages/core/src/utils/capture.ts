import { Matrix, Rectangle, RenderTexture, type ColorSource, type Container, type Renderer } from "pixi.js";

/** Part of the element to take, in its own coordinates. */
export interface CaptureRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CaptureOptions {
  /** Width of the image. With only one side, the other one follows the shape of the area. */
  width?: number;
  height?: number;
  /**
   * What to take. `"view"`, by default, is what the camera of a `Viewport` shows, or the whole element. `"world"` is the whole
   * world of a `Viewport`. A rectangle is a part of the element, in its own coordinates.
   */
  area?: "view" | "world" | CaptureRect;
  /** When the image and the area have different shapes: `"cover"` cuts, `"contain"` leaves empty bands, `"fill"` stretches */
  fit?: "cover" | "contain" | "fill";
  /** Color behind the content. Transparent by default: the background of the canvas is not part of an element. */
  background?: ColorSource;
  /** Number of real pixels for one pixel of the image */
  resolution?: number;
}

interface CaptureSource {
  instance: any;
  context: any;
}

/** By name, the last one mounted at the end. */
const sources = new Map<string, CaptureSource[]>();

export function addCaptureSource(name: string, source: CaptureSource) {
  sources.set(name, [...(sources.get(name) ?? []), source]);
}

export function removeCaptureSource(name: string, instance: unknown) {
  const left = (sources.get(name) ?? []).filter((source) => source.instance !== instance);
  if (left.length) sources.set(name, left);
  else sources.delete(name);
}

/** In the same canvas first: two canvases can use the same names. */
export function findCaptureSource(name: string, context?: unknown): CaptureSource | undefined {
  const found = (sources.get(name) ?? []).filter((source) => !context || source.context === context);
  return found[found.length - 1];
}

/** The world of a `Viewport` is a container of its own, moved by the camera. */
export const captureTarget = (instance: any): Container => instance.viewport ?? instance;

export function captureArea(instance: any, area: CaptureOptions["area"] = "view"): CaptureRect {
  if (typeof area === "object") return area;
  const { viewport } = instance;
  if (!viewport) {
    const { x, y, width, height } = instance.getLocalBounds();
    return { x, y, width, height };
  }
  if (area === "world") return { x: 0, y: 0, width: viewport.worldWidth, height: viewport.worldHeight };
  return {
    x: -viewport.x / viewport.scale.x,
    y: -viewport.y / viewport.scale.y,
    width: viewport.screenWidth / viewport.scale.x,
    height: viewport.screenHeight / viewport.scale.y,
  };
}

export function captureSize({ width, height }: CaptureOptions, area: CaptureRect) {
  const ratio = area.width > 0 && area.height > 0 ? area.width / area.height : 1;
  const w = width ?? (height !== undefined ? height * ratio : area.width);
  const h = height ?? w / ratio;
  return { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) };
}

/** Places the area in an image of this size. */
export function captureTransform(area: CaptureRect, size: { width: number; height: number }, fit: CaptureOptions["fit"] = "cover") {
  let scaleX = size.width / Math.max(area.width, 1e-6);
  let scaleY = size.height / Math.max(area.height, 1e-6);
  if (fit !== "fill") scaleX = scaleY = fit === "contain" ? Math.min(scaleX, scaleY) : Math.max(scaleX, scaleY);
  return new Matrix(
    scaleX,
    0,
    0,
    scaleY,
    (size.width - area.width * scaleX) / 2 - area.x * scaleX,
    (size.height - area.height * scaleY) / 2 - area.y * scaleY,
  );
}

export function renderCapture(renderer: Renderer, instance: any, target: RenderTexture, area: CaptureRect, options: CaptureOptions) {
  renderer.render({
    container: captureTarget(instance),
    target,
    transform: captureTransform(area, target, options.fit),
    clear: true,
    clearColor: options.background ?? [0, 0, 0, 0],
  });
}

export interface CaptureImageOptions extends CaptureOptions {
  /** @default "png" */
  format?: "png" | "jpeg" | "webp";
  /** 0 to 1, for `jpeg` and `webp` */
  quality?: number;
}

/**
 * Takes a picture of the element which has this `captureAs` name.
 *
 * @returns The image as a data URL: it can be saved, or given to `<Sprite image>` and `<img src>`.
 *
 * @example
 * ```ts
 * const picture = await captureImage('world', { width: 320 })
 * localStorage.setItem('save-1-picture', picture)
 * ```
 */
export async function captureImage(name: string, options: CaptureImageOptions = {}): Promise<string> {
  const source = findCaptureSource(name);
  if (!source) throw new Error(`[CanvasEngine] captureImage: no element on the screen has captureAs="${name}"`);
  const renderer: Renderer | undefined = source.context.app()?.renderer;
  if (!renderer) throw new Error("[CanvasEngine] captureImage: the canvas is not ready yet");

  const area = captureArea(source.instance, options.area);
  const resolution = options.resolution ?? 1;
  const texture = RenderTexture.create({ ...captureSize(options, area), resolution, antialias: true });
  try {
    // JPEG has no transparency: it would be black
    const background = options.background ?? (options.format === "jpeg" ? 0xffffff : undefined);
    renderCapture(renderer, source.instance, texture, area, { ...options, background });
    return await renderer.extract.base64({
      target: texture,
      frame: new Rectangle(0, 0, texture.width, texture.height),
      resolution,
      format: (options.format === "jpeg" ? "jpg" : options.format) ?? "png",
      quality: options.quality,
    });
  } finally {
    texture.destroy(true);
  }
}
