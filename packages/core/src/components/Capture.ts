import { RenderTexture, Sprite as PixiSprite, type ColorSource } from "pixi.js";
import type { Subscription } from "rxjs";
import { createComponent, isElementFrozen, registerComponent, type Element } from "../engine/reactive";
import { captureArea, captureSize, captureTarget, findCaptureSource, renderCapture, type CaptureOptions, type CaptureRect } from "../utils/capture";
import { DisplayObject } from "./DisplayObject";
import type { DisplayObjectProps } from "./types/DisplayObject";
import type { SignalOrPrimitive } from "./types";

export interface CaptureProps extends Omit<DisplayObjectProps, "width" | "height"> {
  /** The `captureAs` name of the element to show */
  of: SignalOrPrimitive<string>;
  /** Width of the image. With only one side, the other one follows the shape of the area. */
  width?: SignalOrPrimitive<number>;
  height?: SignalOrPrimitive<number>;
  /** Number of images by second. 0 takes only one image. @default 10 */
  fps?: SignalOrPrimitive<number>;
  /**
   * What to show. `"view"`: what the camera of a `Viewport` shows, or the whole element. `"world"`: the whole world of a
   * `Viewport`. A rectangle: a part of the element, in its own coordinates.
   * @default "view"
   */
  area?: SignalOrPrimitive<"view" | "world" | CaptureRect>;
  /** When the image and the area have different shapes. @default "cover" */
  fit?: SignalOrPrimitive<"cover" | "contain" | "fill">;
  /** Color behind the content. Transparent by default. */
  background?: SignalOrPrimitive<ColorSource>;
  /** Number of real pixels for one pixel of the image. By default, the one of the canvas. */
  resolution?: SignalOrPrimitive<number>;
}

const PICTURE_PROPS = ["of", "width", "height", "area", "fit", "background", "resolution"];

export class CanvasCapture extends DisplayObject(PixiSprite) {
  #target: RenderTexture | null = null;
  #tick: Subscription | undefined;
  /** Seconds since the last image */
  #elapsed = Infinity;
  #warned = false;

  async onMount(element: Element<any>, index?: number) {
    await super.onMount(element, index);
    this.#tick = element.props.context.tick.observable.subscribe(({ value }: any) => {
      if (!isElementFrozen(element)) this.#step((value?.deltaTime ?? 0) / 1000);
    });
  }

  onUpdate(props: any) {
    super.onUpdate(props);
    // Another picture is asked, even with `fps={0}`. Moving this one is not a change.
    if (PICTURE_PROPS.some((key) => key in props)) this.#elapsed = Infinity;
  }

  async onDestroy(parent: Element<any>, afterDestroy?: () => void) {
    await super.onDestroy(parent, () => {
      this.#tick?.unsubscribe();
      afterDestroy?.();
    });
    this.#target?.destroy(true);
    this.#target = null;
  }

  #step(delta: number) {
    this.#elapsed += delta;
    const props = this.getElement()?.props;
    if (!props || this.destroyed || this.globalDisplayStatus < 7) return;
    const fps = props.fps ?? 10;
    if (this.#elapsed !== Infinity && (fps <= 0 || this.#elapsed < 1 / fps)) return;

    const source = findCaptureSource(props.of, props.context);
    const renderer = props.context.app()?.renderer;
    if (!source || !renderer || source.instance.destroyed) return;
    if (this.#isInside(captureTarget(source.instance), props.of)) return;

    const options = props as CaptureOptions;
    const area = captureArea(source.instance, options.area);
    const size = captureSize({ width: toNumber(props.width), height: toNumber(props.height) }, area);
    renderCapture(renderer, source.instance, this.#resize(size, options.resolution ?? renderer.resolution), area, options);
    this.#elapsed = 0;
  }

  #resize({ width, height }: { width: number; height: number }, resolution: number): RenderTexture {
    const target = this.#target;
    if (target && target.width === width && target.height === height && target.source.resolution === resolution) return target;
    this.#target = RenderTexture.create({ width, height, resolution, antialias: true });
    this.texture = this.#target;
    target?.destroy(true);
    // The size of a sprite is a scale of its texture, which was empty until now
    this.setWidth(this.fullProps.width ?? width);
    this.setHeight(this.fullProps.height ?? height);
    return this.#target;
  }

  /** A picture cannot contain itself. */
  #isInside(target: any, name: string) {
    for (let current: any = this; current; current = current.parent) {
      if (current !== target) continue;
      if (!this.#warned) {
        this.#warned = true;
        console.warn(`[CanvasEngine] Capture: put <Capture of="${name}" /> outside the element which has captureAs="${name}".`);
      }
      return true;
    }
    return false;
  }
}

const toNumber = (value: unknown) => (typeof value === "number" ? value : undefined);

registerComponent("Capture", CanvasCapture);

/**
 * Shows another element of the canvas, live: a minimap, a mirror, a security camera.
 *
 * @example
 * ```html
 * <Viewport captureAs="world">...</Viewport>
 * <Capture of="world" area="world" width={180} height={120} fps={10} />
 * ```
 */
export function Capture(props: CaptureProps) {
  return createComponent("Capture", props);
}
