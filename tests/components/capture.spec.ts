import { afterEach, describe, expect, test, vi } from "vitest";
import { Capture, Container, Rect, Viewport, captureImage, h, signal } from "canvasengine";
import { captureArea, captureSize, captureTransform } from "../../packages/core/src/utils/capture";
import { TestBed } from "../../packages/core/testing";

afterEach(() => vi.restoreAllMocks());

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

const mount = async (children: any[]) => {
  const element = await TestBed.createComponent(Container, {}, children);
  await settle();
  const context = element.props.context;
  let frame = 0;
  const step = (deltaTime = 16) => context.tick.set({ timestamp: 0, deltaTime, frame: ++frame, deltaRatio: 1 });
  const render = vi.spyOn(context.app().renderer, "render");
  const pictures = () => render.mock.calls.map(([options]: any) => options).filter((options: any) => options.transform && options.target?.source && options.clearColor);
  const instances = () => (element.componentInstance as any).children as any[];
  return { element, step, render, pictures, instances };
};

const world = (props: any = {}) =>
  h(Viewport, { worldWidth: 2000, worldHeight: 1000, screenWidth: 400, screenHeight: 200, captureAs: "world", ...props }, [
    h(Rect, { width: 50, height: 50, color: "red" }),
  ]);

describe("Capture geometry", () => {
  const viewport = { x: -300, y: -100, scale: { x: 2, y: 2 }, screenWidth: 400, screenHeight: 200, worldWidth: 2000, worldHeight: 1000 };

  test("takes what the camera shows, the world, or a rectangle", () => {
    expect(captureArea({ viewport })).toEqual({ x: 150, y: 50, width: 200, height: 100 });
    expect(captureArea({ viewport }, "world")).toEqual({ x: 0, y: 0, width: 2000, height: 1000 });
    const rect = { x: 1, y: 2, width: 3, height: 4 };
    expect(captureArea({ viewport }, rect)).toEqual(rect);
  });

  test("finds the missing side", () => {
    const area = { x: 0, y: 0, width: 200, height: 100 };
    expect(captureSize({ width: 50 }, area)).toEqual({ width: 50, height: 25 });
    expect(captureSize({ height: 50 }, area)).toEqual({ width: 100, height: 50 });
    expect(captureSize({}, area)).toEqual({ width: 200, height: 100 });
    expect(captureSize({}, { x: 0, y: 0, width: 0, height: 0 })).toEqual({ width: 1, height: 1 });
  });

  test("places the area in the image", () => {
    const area = { x: 100, y: 50, width: 200, height: 100 };
    const at = (fit: any, x: number, y: number) => {
      const point = captureTransform(area, { width: 100, height: 100 }, fit).apply({ x, y });
      return [point.x, point.y];
    };
    expect(at("cover", 200, 100)).toEqual([50, 50]);
    expect(at("cover", 100, 50)).toEqual([-50, 0]);
    expect(at("contain", 100, 50)).toEqual([0, 25]);
    expect(at("fill", 100, 50)).toEqual([0, 0]);
    expect(at("fill", 300, 150)).toEqual([100, 100]);
  });
});

describe("Capture", () => {
  test("shows another element, with its own size", async () => {
    const { step, instances, pictures } = await mount([world(), h(Capture, { of: "world", width: 200, height: 100 })]);
    step();
    const capture = instances().at(-1);
    expect([capture.texture.width, capture.texture.height, capture.width, capture.height]).toEqual([200, 100, 200, 100]);
    step(200);
    expect(pictures().length).toBeGreaterThan(0);
  });

  test("respects its number of images by second", async () => {
    const { step, pictures } = await mount([world(), h(Capture, { of: "world", width: 100, fps: 10 })]);
    step();
    const before = pictures().length;
    for (let i = 0; i < 10; i++) step(50);
    expect(pictures().length - before).toBe(5);
  });

  test("with 0 image by second, only follows its props", async () => {
    const width = signal(100);
    const x = signal(0);
    const { step, pictures } = await mount([world(), h(Capture, { of: "world", width, x, fps: 0 })]);
    step();
    const before = pictures().length;
    x.set(50);
    step(5000);
    expect(pictures().length).toBe(before);
    width.set(150);
    step();
    expect(pictures().length).toBe(before + 1);
  });

  test("does not work for nothing when it is hidden", async () => {
    const { step, render, instances, pictures } = await mount([world(), h(Capture, { of: "world", width: 100, visible: false })]);
    step();
    render.mockClear();
    step(500);
    expect(instances().at(-1).visible).toBe(false);
    expect(pictures()).toHaveLength(0);
  });

  test("a picture inside its own subject gives a warning", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { step } = await mount([
      h(Container, { captureAs: "box" }, h(Rect, { width: 10, height: 10, color: "red" }), h(Capture, { of: "box", width: 100 })),
    ]);
    step();
    step(500);
    expect(warn.mock.calls.filter(([text]) => String(text).includes("outside the element"))).toHaveLength(1);
  });
});

describe("captureImage", () => {
  test("gives a data URL of the asked size, and frees its texture", async () => {
    const { element } = await mount([world()]);
    const { renderer } = element.props.context.app();
    const base64 = vi.spyOn(renderer.extract, "base64").mockResolvedValue("data:image/webp;base64,AA");
    expect(await captureImage("world", { width: 320, format: "webp", quality: 0.8 })).toBe("data:image/webp;base64,AA");
    const options = base64.mock.calls[0][0] as any;
    expect(options).toMatchObject({ format: "webp", quality: 0.8, frame: { width: 320, height: 160 } });
    expect(options.target.destroyed).toBe(true);
  });

  test("says when the name is unknown, also after the element is removed", async () => {
    const name = signal<string | undefined>("hero");
    await mount([h(Container, { captureAs: name }, h(Rect, { width: 10, height: 10, color: "red" }))]);
    name.set(undefined);
    await expect(captureImage("hero")).rejects.toThrow('captureAs="hero"');
  });
});
