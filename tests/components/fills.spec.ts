import { afterEach, describe, expect, test, vi } from "vitest";
import { Assets, FillGradient, FillPattern, Texture } from "pixi.js";
import { Circle, Ellipse, Rect, Text, Triangle, gradient, signal } from "canvasengine";
import { TestBed } from "../../packages/core/testing";

afterEach(() => vi.restoreAllMocks());

const create = async (component: any, props: any) => (await TestBed.createComponent(component, props)).componentInstance as any;
/** What Pixi received to fill (or to stroke) the shape. */
const drawn = (shape: any, action = "fill") => shape.context.instructions.findLast((item: any) => item.action === action)?.data.style;
const hex = (fill: any) => fill.colorStops.map((stop: any) => [stop.offset, stop.color]);

describe("gradient()", () => {
  test("goes down by default, and to the right at 90", () => {
    expect(gradient({ from: "red", to: "blue" })).toMatchObject({ start: { x: 0.5, y: 0 }, end: { x: 0.5, y: 1 } });
    expect(gradient({ from: "red", to: "blue", angle: 90 })).toMatchObject({ start: { x: 0, y: 0.5 }, end: { x: 1, y: 0.5 } });
    expect(gradient({ from: "red", to: "blue", angle: 135 })).toMatchObject({ start: { x: 0, y: 0 }, end: { x: 1, y: 1 } });
  });

  test("the matrix given to Pixi goes from the first color to the last one, whatever the angle", () => {
    for (let angle = 0; angle < 360; angle += 15) {
      const made = gradient({ from: "red", to: "blue", angle });
      const reversed = made.end.x < made.start.x || made.end.y < made.start.y;
      const at = (point: any) => made.transform.applyInverse(point).x;
      expect(at(made.start)).toBeCloseTo(reversed ? 1 : 0);
      expect(at(made.end)).toBeCloseTo(reversed ? 0 : 1);
      expect(at({ x: 0.5, y: 0.5 })).toBeCloseTo(0.5);
    }
  });

  test("puts several colors at equal distances", () => {
    expect(hex(gradient({ colors: ["#ff0000", "#00ff00", "#0000ff"] }))).toEqual([
      [0, "#ff0000ff"],
      [0.5, "#00ff00ff"],
      [1, "#0000ffff"],
    ]);
    expect(hex(gradient({ colors: ["#ff0000"] }))).toHaveLength(2);
  });

  test("gives the same object for the same gradient", () => {
    expect(gradient({ from: "red", to: "blue" }) === gradient({ to: "blue", from: "red" })).toBe(true);
    expect(gradient({ from: "red", to: "blue" }) === gradient({ from: "red", to: "green" })).toBe(false);
  });

  test("makes a new one when Pixi has destroyed it", () => {
    const first = gradient({ from: "red", to: "blue" });
    first.destroy();
    expect(gradient({ from: "red", to: "blue" }).colorStops).toHaveLength(2);
  });

  test("can be radial", () => {
    expect(gradient({ from: "red", to: "blue", radial: true }).type).toBe("radial");
  });
});

describe("shapes", () => {
  test("all of them accept a gradient", async () => {
    for (const [component, props] of [[Rect, {}], [Circle, { radius: 20 }], [Ellipse, {}], [Triangle, {}]] as const) {
      const shape = await create(component, { width: 50, height: 40, color: { from: "red", to: "blue" }, ...props });
      expect(drawn(shape).fill).toBeInstanceOf(FillGradient);
    }
  });

  test("a color and a style of Pixi work as before", async () => {
    expect(drawn(await create(Rect, { width: 50, height: 40, color: "#ff0000" })).color).toBe(0xff0000);
    expect(drawn(await create(Rect, { width: 50, height: 40, color: { color: "#ff0000", alpha: 0.5 } }))).toMatchObject({ color: 0xff0000, alpha: 0.5 });
  });

  test("follows a signal of the gradient, or a signal in it", async () => {
    const color = signal<any>("#ff0000");
    const shape = await create(Rect, { width: 50, height: 40, color });
    color.set("#00ff00");
    expect(drawn(shape).color).toBe(0x00ff00);

    const to = signal("#0000ff");
    const other = await create(Rect, { width: 50, height: 40, color: { from: "#000000", to } });
    expect(hex(drawn(other).fill)[1][1]).toBe("#0000ffff");
    to.set("#ffffff");
    expect(hex(drawn(other).fill)[1][1]).toBe("#ffffffff");
  });

  test("a border too", async () => {
    const shape = await create(Rect, { width: 50, height: 40, color: "red", border: { color: { from: "red", to: "blue" }, width: 4 } });
    expect(drawn(shape, "stroke")).toMatchObject({ width: 4 });
    expect(drawn(shape, "stroke").fill).toBeInstanceOf(FillGradient);
  });

  test("an image is drawn when it is loaded, stretched or repeated", async () => {
    vi.spyOn(Assets, "load").mockImplementation((async () => Texture.WHITE) as any);
    const shape = await create(Rect, { width: 50, height: 40, color: { image: "wood-a.png" } });
    await vi.waitFor(() => expect(drawn(shape).fill).toBeInstanceOf(FillPattern));
    expect(drawn(shape).textureSpace).toBe("local");
    // Already loaded: no empty frame
    const repeated = await create(Rect, { width: 50, height: 40, color: { image: "wood-a.png", repeat: true, scale: 2 } });
    expect(drawn(repeated)).toMatchObject({ textureSpace: "global", matrix: { a: 2, d: 2 } });
  });

  test("keeps its size while the image loads", async () => {
    vi.spyOn(Assets, "load").mockImplementation((() => new Promise(() => {})) as any);
    const shape = await create(Rect, { width: 50, height: 40, color: { image: "never.png" } });
    expect(drawn(shape).alpha).toBe(0);
    expect(shape.getLocalBounds().width).toBe(50);
  });
});

describe("Text", () => {
  test("accepts a gradient, by color or style, and follows its signals", async () => {
    const to = signal("#0000ff");
    const text = await create(Text, { text: "Hello", color: { from: "#ff0000", to } });
    expect(hex(text.style.fill)).toEqual([[0, "#ff0000ff"], [1, "#0000ffff"]]);
    to.set("#00ff00");
    expect(hex(text.style.fill)).toEqual([[0, "#ff0000ff"], [1, "#00ff00ff"]]);
    const styled = await create(Text, { text: "Hello", style: { fontSize: 30, fill: { from: "red", to: "blue" } } });
    expect(styled.style.fill).toBeInstanceOf(FillGradient);
    expect(styled.style.fontSize).toBe(30);
  });

  test("forgets an image which arrives after another color", async () => {
    let finish: (texture: Texture) => void = () => {};
    vi.spyOn(Assets, "load").mockImplementation((() => new Promise((resolve) => (finish = resolve))) as any);
    const color = signal<any>("#ff0000");
    const text = await create(Text, { text: "Hello", color });
    color.set({ image: "slow.png" });
    color.set("#00ff00");
    finish(Texture.WHITE);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(text.style.fill).toBe("#00ff00");
  });
});
