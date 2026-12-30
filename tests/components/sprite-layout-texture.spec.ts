import { afterEach, expect, test, vi } from "vitest";
import { bootstrapCanvas, Canvas, h, Sprite } from "canvasengine";
import { Assets, Texture, TextureSource } from "pixi.js";

let canvas: any;

afterEach(() => {
  canvas?.directives.tick.stop();
  canvas = undefined;
  vi.restoreAllMocks();
});

const textureOf = (width: number, height: number) =>
  new Texture({ source: new TextureSource({ width, height }) });

test("a sprite in a layout is scaled again when its image is loaded after the layout", async () => {
  let loaded!: (texture: Texture) => void;
  vi.spyOn(Assets, "load").mockReturnValue(new Promise((resolve) => (loaded = resolve)) as any);
  const root = document.createElement("div");
  document.body.appendChild(root);
  const element: any = h(Sprite, { image: "late.png", width: 300, height: 200 } as any);
  ({ canvasElement: canvas } = await bootstrapCanvas(root, () => h(Canvas, { width: 300, height: 200 } as any, element)));
  const sprite = element.componentInstance;
  await vi.waitFor(() => expect(sprite.layout).toBeTruthy());
  sprite.layout._forceUpdate = false;
  const forceUpdate = vi.spyOn(sprite.layout, "forceUpdate");

  loaded(textureOf(1920, 1280));
  await vi.waitFor(() => expect(sprite.texture.width).toBe(1920));
  // Asks the next pass of the layout to compute the scale for the new texture
  expect(forceUpdate).toHaveBeenCalled();
});
