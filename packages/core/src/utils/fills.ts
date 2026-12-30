import { isSignal } from "@signe/reactive";
import { Assets, FillGradient, FillPattern, Matrix, Texture, type ColorSource } from "pixi.js";
import type { SignalOrPrimitive } from "../components/types";

export interface GradientFill {
  /** First color */
  from?: SignalOrPrimitive<ColorSource>;
  /** Last color */
  to?: SignalOrPrimitive<ColorSource>;
  /** More than two colors, at equal distances. Used instead of `from` and `to`. */
  colors?: SignalOrPrimitive<ColorSource[]>;
  /** Direction in degrees, as in CSS: 90 goes to the right, 180 goes down. @default 180 */
  angle?: SignalOrPrimitive<number>;
  /** From the center to the edges, instead of a direction */
  radial?: SignalOrPrimitive<boolean>;
}

export interface ImageFill {
  image?: SignalOrPrimitive<string>;
  /** A PixiJS texture, used instead of `image` */
  texture?: SignalOrPrimitive<Texture>;
  /** Repeats the image at its own size, instead of stretching it */
  repeat?: SignalOrPrimitive<boolean>;
  /** Size of the repeated image: 2 is twice as big. @default 1 */
  scale?: SignalOrPrimitive<number>;
}

/** A color, a gradient or an image. */
export type Fill = ColorSource | GradientFill | ImageFill | FillGradient | FillPattern;

const read = (value: any) => (isSignal(value) ? value() : value);

const isDescription = (value: any) =>
  Boolean(value) && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype;

export const isGradient = (value: any): value is GradientFill =>
  isDescription(value) && ("from" in value || "to" in value || "colors" in value);

export const isImageFill = (value: any): value is ImageFill =>
  isDescription(value) && ("image" in value || (value.repeat !== undefined && "texture" in value));

/** The last gradients used: a shape which changes its size is drawn again and again with the same one. */
const gradients = new Map<string, FillGradient>();
const MAX_GRADIENTS = 100;

/**
 * Makes a PixiJS gradient, for your own `draw` functions.
 *
 * @example
 * ```ts
 * const draw = (g) => g.star(50, 50, 5, 40).fill(gradient({ from: '#ff5f6d', to: '#ffc371', angle: 90 }))
 * ```
 */
export function gradient(description: GradientFill): FillGradient {
  const list = read(description.colors) as ColorSource[] | undefined;
  const from = read(description.from) ?? read(description.to);
  const to = read(description.to) ?? from;
  const colors = list?.length ? (list.length > 1 ? list : [list[0], list[0]]) : [from, to];
  const angle = Number(read(description.angle) ?? 180);
  const radial = Boolean(read(description.radial));
  const key = JSON.stringify([radial, angle, colors]);

  let made = gradients.get(key);
  if (made) gradients.delete(key);
  // Pixi empties the gradients of an application destroyed with its textures
  if (!made?.colorStops.length) made = radial ? radialGradient(colors) : linearGradient(colors, angle);
  // The last one used is at the end. A forgotten gradient can still be on the screen: it is not destroyed.
  gradients.set(key, made);
  if (gradients.size > MAX_GRADIENTS) gradients.delete(gradients.keys().next().value!);
  return made;
}

const toStops = (colors: ColorSource[]) => colors.map((color, index) => ({ offset: index / (colors.length - 1), color }));

const radialGradient = (colors: ColorSource[]) =>
  new FillGradient({ type: "radial", colorStops: toStops(colors), textureSpace: "local" });

function linearGradient(colors: ColorSource[], angle: number) {
  const radians = (angle * Math.PI) / 180;
  const round = (value: number) => Math.round(value * 1e6) / 1e6 + 0;
  const x = round(Math.sin(radians));
  const y = round(-Math.cos(radians));
  // From side to side of the shape, whatever the angle
  const half = (Math.abs(x) + Math.abs(y)) / 2;
  const start = { x: round(0.5 - x * half), y: round(0.5 - y * half) };
  const end = { x: round(0.5 + x * half), y: round(0.5 + y * half) };
  const made = new FillGradient({ type: "linear", start, end, colorStops: toStops(colors), textureSpace: "local" });

  // On a shape, Pixi misplaces a gradient which does not start in the top left corner: its matrix is replaced.
  // Its image of the colors is reversed when the gradient goes left or up.
  made.buildGradient();
  const [first, last] = end.x < start.x || end.y < start.y ? [end, start] : [start, end];
  const dx = last.x - first.x;
  const dy = last.y - first.y;
  made.transform = new Matrix(dx, dy, -dy, dx, first.x, first.y);
  return made;
}

/** Images already loaded, by URL. */
const textures = new Map<string, Texture>();
const TRANSPARENT = { color: 0, alpha: 0 };

/**
 * Gives to Pixi a color, a gradient or an image.
 *
 * @param onReady - Called when an image is loaded: until then, the result is transparent
 */
export function toFill(value: any, onReady: () => void, target: "shape" | "text" = "shape"): any {
  if (isGradient(value)) return gradient(value);
  if (!isImageFill(value)) return value;

  const image = read(value.image) as string | undefined;
  const texture = (read(value.texture) as Texture | undefined) ?? (image ? textures.get(image) : undefined);
  if (!texture || texture.destroyed) {
    if (image) {
      Assets.load(image).then(
        (loaded) => {
          if (!loaded || loaded.destroyed) return;
          textures.set(image, loaded);
          onReady();
        },
        (error) => console.error(`[CanvasEngine] cannot load the image "${image}" of a color`, error),
      );
    }
    return TRANSPARENT;
  }

  // A text is painted by the browser, which can only repeat an image
  if (!read(value.repeat) && target === "shape") return new FillPattern({ texture, textureSpace: "local" });
  const pattern = new FillPattern({ texture, repetition: "repeat" });
  const scale = Number(read(value.scale) ?? 1);
  if (scale !== 1) pattern.setTransform(new Matrix().scale(scale, scale));
  return pattern;
}

/** The same for a border: `{ color: gradient, width: 4 }`. */
export function toStroke(border: any, onReady: () => void): any {
  const color = read(border?.color);
  if (!isGradient(color) && !isImageFill(color)) return border;
  const fill = toFill(color, onReady);
  const { color: _color, ...rest } = border;
  return fill === TRANSPARENT ? { ...rest, ...TRANSPARENT } : { ...rest, fill };
}
