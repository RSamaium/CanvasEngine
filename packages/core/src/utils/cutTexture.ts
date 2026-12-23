import { Rectangle, Texture, type TextureSource } from "pixi.js";

/**
 * Frames already cut in each image. A Pixi texture stays registered on its source for as long as
 * the source lives, and `Assets` keeps the sources: a texture cut for each sprite is never freed.
 */
const cutTextures = new WeakMap<TextureSource, Map<string, Texture>>();

/**
 * Gives the part of an image as a texture, the same one for all the sprites that show it.
 */
export function cutTexture(
  source: TextureSource,
  x: number,
  y: number,
  width: number,
  height: number
): Texture {
  let frames = cutTextures.get(source);
  if (!frames) {
    frames = new Map();
    cutTextures.set(source, frames);
  }
  const key = `${x},${y},${width},${height}`;
  let texture = frames.get(key);
  if (!texture || texture.destroyed) {
    texture = new Texture({ source, frame: new Rectangle(x, y, width, height) });
    frames.set(key, texture);
  }
  return texture;
}
