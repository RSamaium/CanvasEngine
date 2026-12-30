import { isSignal } from "@signe/reactive";
import { Assets, Mesh as PixiMesh, MeshGeometry, Texture } from "pixi.js";
import type { Subscription } from "rxjs";
import { createComponent, isElementFrozen, registerComponent, type Element } from "../engine/reactive";
import { hangingRope, ropeMesh, type RopePoint } from "../utils/rope";
import { DisplayObject } from "./DisplayObject";
import type { DisplayObjectProps } from "./types/DisplayObject";
import type { SignalOrPrimitive } from "./types";

export type { RopePoint } from "../utils/rope";

type RopePoints = RopePoint[] | [number, number][];

export interface RopeProps extends DisplayObjectProps {
  /** Image to bend, drawn from left to right along the rope */
  image?: SignalOrPrimitive<string>;
  /** Texture to bend, used instead of `image` */
  texture?: SignalOrPrimitive<Texture>;
  /** The line to follow. A function is called at each frame with the time in seconds. */
  points?: SignalOrPrimitive<RopePoints> | ((time: number) => RopePoints);
  /** Start of a rope which hangs between two ends, used with `to` instead of `points` */
  from?: SignalOrPrimitive<{ x: SignalOrPrimitive<number>; y: SignalOrPrimitive<number> }>;
  /** End of the rope */
  to?: SignalOrPrimitive<{ x: SignalOrPrimitive<number>; y: SignalOrPrimitive<number> }>;
  /** Between `from` and `to`: how much longer than their distance the rope is, in pixels. The more, the lower it hangs. @default 0 */
  slack?: SignalOrPrimitive<number>;
  /** Between `from` and `to`: number of straight parts of the curve. @default 24 */
  segments?: SignalOrPrimitive<number>;
  /** Thickness in pixels. By default, the height of the image. */
  thickness?: SignalOrPrimitive<number>;
  /** Repeats the image along the rope instead of stretching it. @default false */
  repeat?: SignalOrPrimitive<boolean>;
}

const toPoint = (point: any): RopePoint => (Array.isArray(point) ? { x: point[0], y: point[1] } : point);

export class CanvasRope extends DisplayObject(PixiMesh) {
  #tick: Subscription | undefined;
  #time = 0;
  #image: string | undefined;

  constructor() {
    // @ts-ignore - the mixin does not know the options of the Pixi class
    super({ geometry: new MeshGeometry({ positions: new Float32Array(0), uvs: new Float32Array(0), indices: new Uint32Array(0) }), texture: Texture.EMPTY });
  }

  async onMount(element: Element<any>, index?: number) {
    await super.onMount(element, index);
    this.#tick = element.props.context.tick.observable.subscribe(({ value }: any) => {
      if (typeof element.props.points !== "function" || isElementFrozen(element)) return;
      this.#time += (value?.deltaTime ?? 0) / 1000;
      this.#draw();
    });
  }

  onUpdate(props: any) {
    super.onUpdate(props);
    if (this.destroyed || !this.getElement()) return;
    if (props.texture) this.texture = props.texture;
    else if (props.image !== undefined && props.image !== this.#image) this.#load(props.image);
    this.#draw();
  }

  async onDestroy(parent: Element<any>, afterDestroy?: () => void) {
    const { geometry } = this;
    await super.onDestroy(parent, () => {
      this.#tick?.unsubscribe();
      afterDestroy?.();
    });
    geometry?.destroy(true);
  }

  async #load(image: string) {
    this.#image = image;
    const loader = this.getElement()?.props.context.globalLoader;
    const assetId = loader?.registerAsset(image);
    try {
      const texture = await Assets.load(image);
      if (this.destroyed || this.#image !== image) return;
      this.texture = texture;
      this.#draw();
    } catch (error) {
      console.error(`[CanvasEngine] Rope cannot load the image "${image}"`, error);
    } finally {
      if (assetId) loader.completeAsset(assetId);
    }
  }

  #points(): RopePoint[] {
    // `fullProps` can miss a value: when `from.x` changes, only `x` comes
    const element = this.getElement();
    const { from, to, slack, segments, points: value } = element?.props ?? {};
    if (from && to) return hangingRope({ x: Number(from.x), y: Number(from.y) }, { x: Number(to.x), y: Number(to.y) }, Number(slack ?? 0), Number(segments ?? 24));
    // A signal of a list sends what changed in it, not the list
    const source = element?.propObservables?.points as any;
    const points = isSignal(source) ? source() : value;
    const list = typeof points === "function" ? points(this.#time) : points;
    return Array.isArray(list) ? list.map(toPoint) : [];
  }

  #draw() {
    const { repeat, thickness } = this.fullProps as { repeat?: boolean; thickness?: number };
    const texture = this.texture as Texture;
    const height = thickness ?? texture.height;
    if (repeat && texture.source) texture.source.addressMode = "repeat";
    const mesh = ropeMesh(this.#points(), Number(height), repeat ? (texture.width * Number(height)) / Math.max(1, texture.height) : 0);
    const geometry = this.geometry as MeshGeometry;
    geometry.positions = mesh.positions;
    geometry.uvs = mesh.uvs;
    geometry.indices = mesh.indices;
    // Pixi cannot draw a mesh without triangles
    this.renderable = mesh.indices.length > 0 && texture !== Texture.EMPTY;
    this.onViewUpdate();
  }
}

registerComponent("Rope", CanvasRope);

/**
 * An image bent along a line: a rope, a vine, a snake, a tentacle, the trail of a sword.
 *
 * @example
 * ```html
 * <Rope image="vine.png" points={points} />
 * <Rope image="rope.png" from={hook} to={hand} slack={40} repeat={true} />
 * ```
 */
export function Rope(props: RopeProps) {
  return createComponent("Rope", props as any);
}
