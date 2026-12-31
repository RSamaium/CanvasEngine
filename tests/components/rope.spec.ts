import { afterEach, describe, expect, test, vi } from "vitest";
import { Assets, Texture } from "pixi.js";
import { Rope, signal } from "canvasengine";
import { hangingRope, ropeLength, ropeMesh } from "../../packages/core/src/utils/rope";
import { TestBed } from "../../packages/core/testing";

afterEach(() => vi.restoreAllMocks());

describe("Rope shape", () => {
  test("a rope without slack is straight", () => {
    const points = hangingRope({ x: 0, y: 0 }, { x: 100, y: 50 }, 0, 4);
    expect(points).toHaveLength(5);
    expect(points[2]).toEqual({ x: 50, y: 25 });
  });

  test("a rope with slack has the asked length, and hangs", () => {
    for (const [to, slack] of [[{ x: 200, y: 0 }, 40], [{ x: 0, y: 150 }, 60], [{ x: 0, y: 0 }, 100]] as const) {
      const points = hangingRope({ x: 0, y: 0 }, to, slack);
      expect(ropeLength(points)).toBeCloseTo(Math.hypot(to.x, to.y) + slack, 1);
      expect(Math.max(...points.map((point) => point.y))).toBeGreaterThan(to.y);
      expect(points.at(-1)).toEqual({ x: to.x, y: to.y });
    }
  });

  test("the band has the asked thickness, the top of the image above", () => {
    const { positions, uvs, indices } = ropeMesh([{ x: 0, y: 0 }, { x: 100, y: 0 }], 20);
    expect([...positions]).toEqual([0, -10, -0, 10, 100, -10, 100, 10].map((value) => value + 0));
    expect([...uvs]).toEqual([0, 0, 0, 1, 1, 0, 1, 1]);
    expect([...indices]).toEqual([0, 1, 2, 2, 1, 3]);
  });

  test("keeps its thickness in a corner", () => {
    const { positions } = ropeMesh([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }], 20);
    expect([...positions.slice(4, 8)].map(Math.round)).toEqual([110, -10, 90, 10]);
  });

  test("the image follows the length, not the number of points", () => {
    const { uvs } = ropeMesh([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 100, y: 0 }], 20);
    expect(uvs[4]).toBeCloseTo(0.1);
    const repeated = ropeMesh([{ x: 0, y: 0 }, { x: 100, y: 0 }], 20, 25);
    expect(repeated.uvs[4]).toBe(4);
  });

  test("has no hole with points at the same place, a half turn, or not enough points", () => {
    const same = ropeMesh([{ x: 5, y: 5 }, { x: 5, y: 5 }, { x: 5, y: 5 }], 20);
    const back = ropeMesh([{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 0, y: 0 }], 20);
    for (const mesh of [same, back]) expect([...mesh.positions, ...mesh.uvs].every(Number.isFinite)).toBe(true);
    expect(ropeMesh([{ x: 0, y: 0 }], 20).indices).toHaveLength(0);
    expect(ropeMesh([], 20).positions).toHaveLength(0);
  });
});

describe("Rope", () => {
  const mount = async (props: any) => {
    const element = await TestBed.createComponent(Rope, props);
    const rope = element.componentInstance as any;
    const step = (deltaTime: number) =>
      element.props.context.tick.set({ timestamp: 0, deltaTime, frame: 1, deltaRatio: 1 });
    const end = () => [...rope.geometry.positions.slice(-4)].map((value: number) => Math.round(value));
    return { rope, step, end };
  };

  test("follows the signal of its points", async () => {
    const points = signal<any>([[0, 0], [100, 0]]);
    const { rope, end } = await mount({ texture: Texture.WHITE, thickness: 10, points });
    expect(end()).toEqual([100, -5, 100, 5]);
    points.set([{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 80, y: 0 }]);
    expect(end()).toEqual([80, -5, 80, 5]);
    expect(rope.renderable).toBe(true);
    points.set([]);
    expect(rope.renderable).toBe(false);
  });

  test("a function moves it at each frame", async () => {
    const { step, end } = await mount({ texture: Texture.WHITE, thickness: 10, points: (time: number) => [[0, 0], [time * 100, 0]] });
    step(1000);
    step(1000);
    expect(end()).toEqual([200, -5, 200, 5]);
  });

  test("hangs between two ends made of signals", async () => {
    const x = signal(100);
    const { end } = await mount({ texture: Texture.WHITE, thickness: 10, from: { x: 0, y: 0 }, to: { x, y: 0 } });
    expect(end()).toEqual([100, -5, 100, 5]);
    x.set(150);
    expect(end()).toEqual([150, -5, 150, 5]);
  });

  test("appears when its image is loaded", async () => {
    let finish: (texture: Texture) => void = () => {};
    vi.spyOn(Assets, "load").mockImplementation((() => new Promise((resolve) => (finish = resolve))) as any);
    const { rope } = await mount({ image: "vine.png", points: [[0, 0], [100, 0]] });
    expect(rope.renderable).toBe(false);
    finish(Texture.WHITE);
    await vi.waitFor(() => expect(rope.renderable).toBe(true));
  });
});
