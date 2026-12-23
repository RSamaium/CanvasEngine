import { ImageSource, Rectangle, Texture, type Renderer, type TextureSource } from "pixi.js";

/**
 * Frames already cut in each image. A Pixi texture stays registered on its source for as long as
 * the source lives, and `Assets` keeps the sources: a texture cut for each sprite is never freed.
 */
const cutTextures = new WeakMap<TextureSource, Map<string, Texture>>();

/** A part of an image too large for the graphics card, in the coordinates of the image. */
interface ImagePart {
  area: Rectangle;
  source: TextureSource;
}

const imageParts = new WeakMap<TextureSource, ImagePart[]>();

const maxTextureSizes = new WeakMap<object, number>();

/**
 * Gives the largest width and height of an image that the graphics card accepts.
 */
export function getMaxTextureSize(renderer?: Renderer | null): number {
  if (!renderer) return Infinity;
  let size = maxTextureSizes.get(renderer);
  if (size === undefined) {
    const { gl, gpu } = renderer as any;
    size = Number(gl?.getParameter?.(gl.MAX_TEXTURE_SIZE) ?? gpu?.device?.limits?.maxTextureDimension2D) || Infinity;
    maxTextureSizes.set(renderer, size);
  }
  return size;
}

/**
 * Copies the part of the image that starts at a frame, as large as the graphics card accepts: the
 * next frames of the sheet are in it too.
 */
function getImagePart(source: TextureSource, frame: Rectangle, maxSize: number): ImagePart | null {
  let parts = imageParts.get(source);
  if (!parts) {
    parts = [];
    imageParts.set(source, parts);
    const created = parts;
    source.once("destroy", () => created.forEach((part) => part.source.destroy()));
  }
  // `containsRect` leaves out a frame on the right or bottom edge
  const existing = parts.find(({ area }) =>
    frame.x >= area.x && frame.y >= area.y && frame.right <= area.right && frame.bottom <= area.bottom
  );
  if (existing) return existing;

  const resolution = source.resolution;
  const max = Math.floor(maxSize / resolution);
  if (!source.resource || frame.width > max || frame.height > max) return null;

  // From the edge of the image when it fits: the sheet is cut in as few parts as possible
  const x = source.width <= max ? 0 : frame.x;
  const y = source.height <= max ? 0 : frame.y;
  const area = new Rectangle(x, y, Math.min(max, source.width - x), Math.min(max, source.height - y));

  const canvas = document.createElement("canvas");
  canvas.width = Math.round(area.width * resolution);
  canvas.height = Math.round(area.height * resolution);
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.drawImage(source.resource, -area.x * resolution, -area.y * resolution);

  const part = {
    area,
    source: new ImageSource({
      resource: canvas,
      resolution,
      scaleMode: source.scaleMode,
      addressMode: source.addressMode,
      autoGenerateMipmaps: source.autoGenerateMipmaps,
    }),
  };
  parts.push(part);
  return part;
}

/**
 * Gives the part of an image as a texture, the same one for all the sprites that show it.
 *
 * An image larger than `maxSize` is refused by the graphics card, and drawn black: its frames are
 * taken from smaller copies of its parts.
 */
export function cutTexture(
  source: TextureSource,
  x: number,
  y: number,
  width: number,
  height: number,
  maxSize = Infinity
): Texture {
  let frames = cutTextures.get(source);
  if (!frames) {
    frames = new Map();
    cutTextures.set(source, frames);
  }
  const key = `${x},${y},${width},${height}`;
  let texture = frames.get(key);
  if (!texture || texture.destroyed) {
    const frame = new Rectangle(x, y, width, height);
    const isTooLarge = source.pixelWidth > maxSize || source.pixelHeight > maxSize;
    const part = isTooLarge ? getImagePart(source, frame, maxSize) : null;
    texture = part
      ? new Texture({ source: part.source, frame: new Rectangle(x - part.area.x, y - part.area.y, width, height) })
      : new Texture({ source, frame });
    frames.set(key, texture);
  }
  return texture;
}
