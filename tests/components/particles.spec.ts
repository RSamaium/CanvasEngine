import { afterEach, describe, expect, test, vi } from "vitest";
import { Assets, Texture } from "pixi.js";
import { Particles, signal } from "canvasengine";
import { TestBed } from "../../packages/core/testing";

afterEach(() => vi.restoreAllMocks());

const mount = async (props: any) => {
  const element = await TestBed.createComponent(Particles, props);
  const container = element.componentInstance as any;
  let frame = 0;
  const step = (deltaTime: number) =>
    element.props.context.tick.set({ timestamp: 0, deltaTime, frame: ++frame, deltaRatio: 1 });
  return { container, particles: container.particleChildren as any[], step, element };
};

describe("Particles", () => {
  test("creates its particles, with their own values", async () => {
    const { particles } = await mount({ count: 3, create: (i: number) => ({ x: i * 10, y: 5, scale: 2, speed: i }) });
    expect(particles.map(({ x, y, scaleX, scaleY, speed }) => [x, y, scaleX, scaleY, speed])).toEqual([
      [0, 5, 2, 2, 0],
      [10, 5, 2, 2, 1],
      [20, 5, 2, 2, 2],
    ]);
  });

  test("gives the time in seconds to update", async () => {
    const { particles, step } = await mount({
      count: 1,
      create: () => ({ speed: 100 }),
      update: (p: any, delta: number) => {
        p.y += p.speed * delta;
      },
    });
    step(50);
    expect(particles[0].y).toBeCloseTo(5);
    // Back on the page after a pause: no jump
    step(60000);
    expect(particles[0].y).toBeCloseTo(15);
  });

  test("starts a particle again when update returns false", async () => {
    let created = 0;
    const { particles, step } = await mount({
      count: 1,
      create: () => ({ x: ++created }),
      update: (p: any) => {
        p.alpha = 0.5;
        p.rotation = 3;
        return p.x > 1;
      },
    });
    step(16);
    expect(particles[0]).toMatchObject({ x: 2, alpha: 1, rotation: 0 });
    step(16);
    expect(particles[0]).toMatchObject({ x: 2, alpha: 0.5, rotation: 3 });
  });

  test("follows the signal of count, and keeps the first ones", async () => {
    const count = signal(2);
    const { container } = await mount({ count, create: (i: number) => ({ x: i }) });
    const first = container.particleChildren[0];
    count.set(4);
    expect(container.particleChildren.map((p: any) => p.x)).toEqual([0, 1, 2, 3]);
    expect(container.particleChildren[0] === first).toBe(true);
    count.set(1);
    expect(container.particleChildren).toHaveLength(1);
    count.set(-5);
    expect(container.particleChildren).toHaveLength(0);
  });

  test("waits for its image, then keeps the last one asked", async () => {
    const pending: Record<string, (texture: Texture) => void> = {};
    vi.spyOn(Assets, "load").mockImplementation(((url: string) => new Promise((resolve) => (pending[url] = resolve))) as any);
    const image = signal("a.png");
    const { container } = await mount({ image, count: 2 });
    expect(container.particleChildren).toHaveLength(0);
    image.set("b.png");
    const b = new Texture();
    pending["b.png"](b);
    await vi.waitFor(() => expect(container.particleChildren).toHaveLength(2));
    pending["a.png"](new Texture());
    await Promise.resolve();
    expect(container.particleChildren.every((p: any) => p.texture === b)).toBe(true);
  });

  test("does not move while it is frozen", async () => {
    const freeze = signal(true);
    const update = vi.fn();
    const { step } = await mount({ count: 1, update, freeze });
    step(16);
    expect(update).not.toHaveBeenCalled();
    freeze.set(false);
    step(16);
    expect(update).toHaveBeenCalledTimes(1);
  });

  test("only sends to the graphics card what changes", async () => {
    const dynamic = (container: any) =>
      Object.keys(container._properties).filter((key) => container._properties[key].dynamic).sort();
    expect(dynamic((await mount({ count: 1 })).container)).toEqual([]);
    expect(dynamic((await mount({ count: 1, update: () => {} })).container)).toEqual(["color", "position", "rotation", "uvs", "vertex"]);
    const { container } = await mount({ count: 1, update: () => {}, dynamicProperties: { position: true } });
    expect(dynamic(container)).toEqual(["position"]);
  });
});
