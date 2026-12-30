import { Assets, Bounds, Mesh as PixiMesh, PerspectivePlaneGeometry, Texture } from "pixi.js";
import { createComponent, registerComponent } from "../engine/reactive";
import { isPercent, toNumeric } from "../utils/functions";
import { DisplayObject } from "./DisplayObject";
import type { DisplayObjectProps } from "./types/DisplayObject";
import type { SignalOrPrimitive } from "./types";

export interface Card3DProps extends DisplayObjectProps {
  /** Image of the front, or a texture */
  front?: SignalOrPrimitive<string | Texture>;
  /** Image of the back, or a texture. Without it, the front is seen from behind. */
  back?: SignalOrPrimitive<string | Texture>;
  /** Turns the card like a page, in degrees: 0 shows the front, 180 the back. @default 0 */
  flip?: SignalOrPrimitive<number>;
  /** Leans the card backwards, in degrees. @default 0 */
  tilt?: SignalOrPrimitive<number>;
  /** Distance of the eye, in pixels. The smaller, the stronger the effect. @default 800 */
  perspective?: SignalOrPrimitive<number>;
}

type Point = { x: number; y: number };
type Side = "front" | "back";

/**
 * Corners of a card turned in space, as they are seen: top left, top right, bottom right, bottom left.
 *
 * @param area - Positive when the front is visible, 0 when the card is seen from its edge
 */
export function projectCard(width: number, height: number, flip: number, tilt: number, perspective: number) {
  const a = (flip * Math.PI) / 180;
  const b = (tilt * Math.PI) / 180;
  const [cosA, sinA, cosB, sinB] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b)];
  const eye = Math.max(1, perspective);
  const project = (x: number, y: number): Point => {
    const depth = x * sinA;
    // A corner cannot go behind the eye
    const scale = eye / Math.max(eye * 0.1, eye + depth * cosB - y * sinB);
    return { x: width / 2 + x * cosA * scale, y: height / 2 + (y * cosB + depth * sinB) * scale };
  };
  const corners = [
    project(-width / 2, -height / 2),
    project(width / 2, -height / 2),
    project(width / 2, height / 2),
    project(-width / 2, height / 2),
  ];
  let area = 0;
  corners.forEach((point, index) => {
    const next = corners[(index + 1) % 4];
    area += (point.x * next.y - next.x * point.y) / 2;
  });
  return { corners, area };
}

export class CanvasCard3D extends DisplayObject(PixiMesh) {
  // The anchor moves the card itself: a mesh has none
  isCustomAnchor = true;
  #textures: Partial<Record<Side, Texture>> = {};
  #sources: Partial<Record<Side, unknown>> = {};
  #flat = new Bounds();

  constructor() {
    // @ts-ignore - the mixin does not know the options of the Pixi class
    super({
      geometry: new PerspectivePlaneGeometry({ width: 1, height: 1, verticesX: 10, verticesY: 10 }),
      texture: Texture.EMPTY,
    });
  }

  onUpdate(props: any) {
    super.onUpdate(props);
    if (this.destroyed || !this.getElement()) return;
    if (props.front !== undefined) this.#setSide("front", props.front);
    if (props.back !== undefined) this.#setSide("back", props.back);
    this.#draw();
  }

  async onDestroy(parent: any, afterDestroy?: () => void) {
    const { geometry } = this;
    await super.onDestroy(parent, afterDestroy);
    geometry?.destroy(true);
  }

  /** The size is the one of the card, not a scale of what is seen of it. */
  setWidth(width: any) {
    if (this.parentIsFlex || this.layout) super.setWidth(width);
    else this.setDisplaySize(toNumeric(width) as any, undefined);
  }

  setHeight(height: any) {
    if (this.parentIsFlex || this.layout) super.setHeight(height);
    else this.setDisplaySize(undefined, toNumeric(height) as any);
  }

  /** In a layout, the place taken does not change while the card turns. */
  get bounds(): Bounds {
    return this.layout ? this.#flat : (this.geometry?.bounds ?? this.#flat);
  }

  #setSide(side: Side, value: string | Texture) {
    if (this.#sources[side] === value) return;
    this.#sources[side] = value;
    if (typeof value === "string") this.#load(side, value);
    else this.#textures[side] = value;
  }

  async #load(side: Side, image: string) {
    const loader = this.getElement()?.props.context.globalLoader;
    const assetId = loader?.registerAsset(image);
    try {
      const texture = await Assets.load(image);
      if (this.destroyed || this.#sources[side] !== image) return;
      this.#textures[side] = texture;
      this.#draw();
    } catch (error) {
      console.error(`[CanvasEngine] Card3D cannot load the image "${image}"`, error);
    } finally {
      if (assetId) loader.completeAsset(assetId);
    }
  }

  #size() {
    const { width, height } = this.fullProps as any;
    const { front, back } = this.#textures;
    const image = front ?? back;
    const own = (value: any, natural: number) =>
      value === undefined || isPercent(value) ? natural : Number(toNumeric(value));
    const ratio = image?.width ? image.height / image.width : 1;
    // With only one side given, the image keeps its proportions
    const w = own(width, height !== undefined && !isPercent(height) ? Number(toNumeric(height)) / ratio : (image?.width ?? 0));
    const h = own(height, width !== undefined && !isPercent(width) ? w * ratio : (image?.height ?? 0));
    return { width: w, height: h };
  }

  #draw() {
    const { flip = 0, tilt = 0, perspective = 800, anchor } = this.fullProps as any;
    const { width, height } = this.#size();
    const { corners, area } = projectCard(width, height, Number(flip), Number(tilt), Number(perspective));
    const [anchorX, anchorY] = Array.isArray(anchor)
      ? anchor
      : typeof anchor === "object" && anchor
        ? [anchor.x ?? 0, anchor.y ?? 0]
        : [anchor ?? 0, anchor ?? 0];
    const left = -anchorX * width;
    const top = -anchorY * height;
    this.#flat.set(left, top, left + width, top + height);
    this.#reserve(width, height);

    const seen: Side = area < 0 ? "back" : "front";
    const texture = this.#textures[seen] ?? (seen === "back" && this.#sources.back === undefined ? this.#textures.front : undefined);
    // Seen from its edge, the card has no surface
    this.renderable = Boolean(texture) && Math.abs(area) > 0.01;
    if (this.renderable) {
      this.texture = texture!;
      // The back has its own left side, which is behind the right side of the front
      const [tl, tr, br, bl] = seen === "back" && this.#textures.back ? [corners[1], corners[0], corners[3], corners[2]] : corners;
      const geometry = this.geometry as unknown as PerspectivePlaneGeometry;
      geometry.setCorners(tl.x + left, tl.y + top, tr.x + left, tr.y + top, br.x + left, br.y + top, bl.x + left, bl.y + top);
    }
    this.onViewUpdate();
  }

  /** Gives to the layout the size of the image. */
  #reserve(width: number, height: number) {
    if (!width || !height) return;
    const free = { width: this.fullProps.width === undefined, height: this.fullProps.height === undefined };
    if (free.width) this.setDisplaySize(width, undefined);
    if (free.height) this.setDisplaySize(undefined, height);
    if (!this.parentIsFlex || !(free.width || free.height)) return;
    const layout = (this as any).layout?.style;
    if ((free.width && layout?.width !== width) || (free.height && layout?.height !== height)) {
      (this as any).layout = { ...(free.width ? { width } : {}), ...(free.height ? { height } : {}) };
    }
  }
}

registerComponent("Card3D", CanvasCard3D);

/**
 * A card with two sides, which turns in space.
 *
 * @example
 * ```html
 * <Card3D front="ace.png" back="back.png" flip={flip} />
 * ```
 */
export function Card3D(props: Card3DProps) {
  return createComponent("Card3D", props as any);
}
