import { afterEach, describe, expect, test, vi } from "vitest";
import { Assets, Texture, TextureSource } from "pixi.js";
import { GifSource } from "pixi.js/gif";
import { Container, Gif, h, signal } from "canvasengine";
import { TestBed } from "../../packages/core/testing";

afterEach(() => vi.restoreAllMocks());

/** Three images of 100 ms. */
const source = () =>
  new GifSource(
    [0, 1, 2].map((index) => ({
      start: index * 100,
      end: (index + 1) * 100,
      texture: new Texture({ source: new TextureSource({ width: 20, height: 30 }) }) as any,
    })),
  );

const mount = async (props: any) => {
  const element = await TestBed.createComponent(Gif, props);
  const gif = element.componentInstance as any;
  let frame = 0;
  await new Promise((resolve) => setTimeout(resolve, 0));
  const step = (deltaTime: number) => element.props.context.tick.set({ timestamp: 0, deltaTime, frame: ++frame, deltaRatio: 1 });
  const image = (gifSource: GifSource) => gifSource.frames.findIndex(({ texture }) => texture === gif.texture);
  return { step, image };
};

describe("Gif", () => {
  test("shows each image for its duration, then starts again", async () => {
    const src = source();
    const onLoop = vi.fn();
    const { step, image } = await mount({ src, onLoop });
    const seen = [image(src)];
    for (let i = 0; i < 6; i++) {
      step(50);
      seen.push(image(src));
    }
    expect(seen).toEqual([0, 0, 1, 1, 2, 2, 0]);
    expect(onLoop).toHaveBeenCalledTimes(1);
  });

  test("stops and continues with its signal", async () => {
    const src = source();
    const playing = signal(true);
    const { step, image } = await mount({ src, playing });
    step(120);
    playing.set(false);
    step(500);
    expect(image(src)).toBe(1);
    playing.set(true);
    step(100);
    expect(image(src)).toBe(2);
  });

  test("without loop, stays on the last image and can be played again", async () => {
    const src = source();
    const playing = signal(true);
    const onComplete = vi.fn();
    const { step, image } = await mount({ src, loop: false, playing, onComplete });
    step(1000);
    step(1000);
    expect(image(src)).toBe(2);
    expect(onComplete).toHaveBeenCalledTimes(1);
    playing.set(false);
    playing.set(true);
    await vi.waitFor(() => expect(image(src)).toBe(0));
  });

  test("follows its speed, and stops when the game is frozen", async () => {
    const src = source();
    const freeze = signal(false);
    const { step, image } = await mount({ src, speed: 2, freeze });
    step(60);
    expect(image(src)).toBe(1);
    freeze.set(true);
    step(60);
    expect(image(src)).toBe(1);
  });

  test("loads its file, and forgets one which arrives too late", async () => {
    const files: Record<string, GifSource> = { "a.gif": source(), "b.gif": source() };
    const finish: Record<string, () => void> = {};
    vi.spyOn(Assets, "load").mockImplementation(
      (({ src }: any) => new Promise((resolve) => (finish[src] = () => resolve(files[src])))) as any,
    );
    const src = signal("a.gif");
    const { image } = await mount({ src });
    await vi.waitFor(() => expect(finish["a.gif"]).toBeTruthy());
    src.set("b.gif");
    await vi.waitFor(() => expect(finish["b.gif"]).toBeTruthy());
    finish["b.gif"]();
    await vi.waitFor(() => expect(image(files["b.gif"])).toBe(0));
    finish["a.gif"]();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(image(files["b.gif"])).toBe(0);
  });

  test("keeps the asked size", async () => {
    const element = await TestBed.createComponent(Container, {}, [h(Gif, { src: source(), width: 40, height: 60 })]);
    await new Promise((resolve) => setTimeout(resolve, 0));
    const gif = (element.componentInstance as any).children[0];
    expect([gif.width, gif.height]).toEqual([40, 60]);
  });
});
