import { describe, expect, test, vi } from "vitest";
import { Container, Rect, cond, h, signal } from "canvasengine";
import { TestBed } from "../../packages/core/testing";

/** One rendering, then what it plans for the next one. */
const frame = async () => {
  (TestBed as any).lastApp.render();
  await new Promise((resolve) => setTimeout(resolve, 0));
};

const mount = async (props: any, children: any[]) => {
  const element = await TestBed.createComponent(Container, props, children);
  const container = element.componentInstance as any;
  for (let i = 0; i < 4; i++) await frame();
  const redraw = vi.spyOn(container, "updateCacheTexture");
  return { container, redraw, element };
};

const rect = (props: any = {}) => h(Rect, { width: 10, height: 10, color: "red", ...props });

describe("Container cacheAsTexture", () => {
  test("is off by default", async () => {
    const { container } = await mount({}, [rect()]);
    expect(container.isCachedAsTexture).toBe(false);
    expect(container.onRender).toBeNull();
  });

  test("gives its options to Pixi", async () => {
    const { container } = await mount({ cacheAsTexture: { resolution: 2, antialias: true } }, [rect()]);
    expect(container.isCachedAsTexture).toBe(true);
    expect(container.renderGroup.textureOptions).toMatchObject({ resolution: 2, antialias: true });
  });

  test("follows a signal", async () => {
    const cached = signal(true);
    const { container } = await mount({ cacheAsTexture: cached }, [rect()]);
    expect(container.isCachedAsTexture).toBe(true);
    cached.set(false);
    expect(container.isCachedAsTexture).toBe(false);
    cached.set(true);
    expect(container.isCachedAsTexture).toBe(true);
  });

  test("does not draw again when nothing changes, nor when the container moves", async () => {
    const x = signal(0);
    const { redraw } = await mount({ cacheAsTexture: true, x }, [rect()]);
    await frame();
    x.set(50);
    await frame();
    await frame();
    expect(redraw).not.toHaveBeenCalled();
  });

  test("draws again when a child moves, changes, comes or leaves", async () => {
    const x = signal(0);
    const color = signal("red");
    const shown = signal(false);
    const { redraw } = await mount({ cacheAsTexture: true }, [rect({ x, color }), cond(shown, () => rect({ y: 20 }))]);
    const change = async (action: () => void) => {
      redraw.mockClear();
      action();
      await frame();
      await frame();
      await frame();
      return redraw.mock.calls.length;
    };
    expect(await change(() => x.set(5))).toBe(1);
    expect(await change(() => color.set("blue"))).toBe(1);
    expect(await change(() => shown.set(true))).toBeGreaterThan(0);
    expect(await change(() => shown.set(false))).toBeGreaterThan(0);
    expect(await change(() => {})).toBe(0);
  });

  test("with a key, only draws again when the key changes", async () => {
    const x = signal(0);
    const version = signal(0);
    const { redraw, element } = await mount({ cacheAsTexture: true, cacheKey: version }, [rect({ x })]);
    x.set(5);
    await frame();
    await frame();
    redraw.mockClear();
    x.set(10);
    await frame();
    expect(redraw).not.toHaveBeenCalled();
    version.set(1);
    expect(redraw).toHaveBeenCalledTimes(1);

    // An image which arrives late is not forgotten
    await frame();
    redraw.mockClear();
    const loader = element.props.context.globalLoader;
    loader.completeAsset(loader.registerAsset("late.png"));
    x.set(15);
    await frame();
    expect(redraw).toHaveBeenCalledTimes(1);
  });

  test("sees the changes of a cached container inside another one", async () => {
    const x = signal(0);
    const { redraw } = await mount({ cacheAsTexture: true }, [h(Container, { cacheAsTexture: true }, rect({ x }))]);
    x.set(5);
    await frame();
    expect(redraw).toHaveBeenCalled();
  });

  test("the size of the texture follows the content", async () => {
    const width = signal(10);
    const { container } = await mount({ cacheAsTexture: true }, [rect({ width })]);
    width.set(100);
    await frame();
    await frame();
    expect(container.renderGroup._textureBounds.maxX).toBe(100);
  });
});
