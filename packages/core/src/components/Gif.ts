import { Assets } from "pixi.js";
import type { GifSource } from "pixi.js/gif";
import type { Subscription } from "rxjs";
import { createComponent, isElementFrozen, registerComponent, type Element } from "../engine/reactive";
import { CanvasSprite } from "./Sprite";
import type { DisplayObjectProps } from "./types/DisplayObject";
import type { SignalOrPrimitive } from "./types";

export interface GifProps extends DisplayObjectProps {
  /** URL of the GIF, or a `GifSource` of PixiJS */
  src?: SignalOrPrimitive<string | GifSource>;
  /** `false` stops on the current image. @default true */
  playing?: SignalOrPrimitive<boolean>;
  /** Starts again at the end. @default true */
  loop?: SignalOrPrimitive<boolean>;
  /** Speed of the animation: 2 is twice as fast. @default 1 */
  speed?: SignalOrPrimitive<number>;
  /** Called at the end, when `loop` is false */
  onComplete?: () => void;
  /** Called each time the animation starts again */
  onLoop?: () => void;
}

export class CanvasGif extends CanvasSprite {
  #tick: Subscription | undefined;
  #requested: unknown;
  #source: GifSource | undefined;
  #time = 0;
  #ended = false;

  async onMount(element: Element<any>) {
    await super.onMount(element as any);
    this.#tick = element.props.context.tick.observable.subscribe(({ value }: any) => {
      if (!isElementFrozen(element)) this.#advance(value?.deltaTime ?? 0);
    });
  }

  async onUpdate(props: any) {
    // The images of the sprite are the ones of the GIF
    await super.onUpdate(props);
    if (this.destroyed || !this.getElement()) return;
    if (props.src !== undefined && props.src !== this.#requested) await this.#open(props.src);
    // Started again after its end: from the first image
    if (this.#ended && (props.playing === true || props.loop === true)) this.#restart();
  }

  async onDestroy(parent: any, afterDestroy: () => void) {
    this.#tick?.unsubscribe();
    this.#source = undefined;
    await super.onDestroy(parent, afterDestroy);
  }

  async #open(src: string | GifSource) {
    this.#requested = src;
    if (typeof src !== "string") return this.#show(src);
    const loader = this.getElement()?.props.context.globalLoader;
    const assetId = loader?.registerAsset(src);
    try {
      // The reader of GIF files is only downloaded by the games which use it
      await import("pixi.js/gif");
      const source = await Assets.load<GifSource>({ src, parser: "gif" });
      if (!this.destroyed && this.#requested === src) this.#show(source);
    } catch (error) {
      console.error(`[CanvasEngine] Gif cannot load "${src}"`, error);
    } finally {
      if (assetId) loader.completeAsset(assetId);
    }
  }

  #show(source: GifSource) {
    this.#source = source;
    this.#restart();
  }

  #restart() {
    this.#time = 0;
    this.#ended = false;
    this.#draw();
  }

  #advance(elapsed: number) {
    const source = this.#source;
    const { playing = true, loop = true, speed = 1, onComplete, onLoop } = this.fullProps as any;
    if (!source || !playing || this.#ended || this.destroyed || !(source.duration > 0)) return;
    this.#time += Math.max(0, elapsed * Number(speed));
    if (this.#time < source.duration) return this.#draw();
    if (loop) {
      this.#time %= source.duration;
      this.#draw();
      onLoop?.();
    } else {
      this.#time = source.duration;
      this.#ended = true;
      this.#draw();
      onComplete?.();
    }
  }

  #draw() {
    const frames = this.#source?.frames;
    if (!frames?.length) return;
    const frame = frames.find(({ end }) => this.#time < end) ?? frames[frames.length - 1];
    if (this.texture !== frame.texture) this.texture = frame.texture;
  }
}

registerComponent("Gif", CanvasGif);

/**
 * An animated GIF.
 *
 * @example
 * ```html
 * <Gif src="torch.gif" playing={isLit} />
 * ```
 */
export function Gif(props: GifProps) {
  return createComponent("Gif", props as any);
}
