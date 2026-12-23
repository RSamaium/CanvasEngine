import { Texture } from "pixi.js";
import { describe, expect, test } from "vitest";
import { cutTexture } from "../../packages/core/src/utils/cutTexture";

const createSource = () => new Texture().source;

describe("cutTexture", () => {
  test("cuts each frame of an image only once", () => {
    const source = createSource();
    const frame = cutTexture(source, 32, 0, 32, 48);

    expect(frame.source).toBe(source);
    expect(frame.frame).toMatchObject({ x: 32, y: 0, width: 32, height: 48 });
    expect(cutTexture(source, 32, 0, 32, 48)).toBe(frame);
    expect(cutTexture(source, 0, 0, 32, 48)).not.toBe(frame);
  });

  test("does not leave more listeners on the image for each sprite", () => {
    const source = createSource();
    cutTexture(source, 0, 0, 16, 16);
    const listeners = source.listenerCount("resize");
    for (let i = 0; i < 50; i++) cutTexture(source, 0, 0, 16, 16);

    expect(source.listenerCount("resize")).toBe(listeners);
  });

  test("cuts again a frame that was destroyed", () => {
    const source = createSource();
    const frame = cutTexture(source, 0, 0, 16, 16);
    frame.destroy();

    expect(cutTexture(source, 0, 0, 16, 16).destroyed).toBe(false);
  });
});
