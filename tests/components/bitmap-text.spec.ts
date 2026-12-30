import { afterEach, describe, expect, test, vi } from "vitest";
import { Assets } from "pixi.js";
import { BitmapText, Container, h, signal } from "canvasengine";
import { TestBed } from "../../packages/core/testing";

afterEach(() => vi.restoreAllMocks());

const create = async (props: any) => (await TestBed.createComponent(BitmapText, props)).componentInstance as any;

describe("BitmapText", () => {
  test("takes the same props as Text", async () => {
    const text = await create({ text: "Hello", size: 32, color: "#ff0000", fontFamily: "Arial", style: { letterSpacing: 2 }, x: 10 });
    expect(text.text).toBe("Hello");
    expect(text.style.fontSize).toBe(32);
    expect(text.style.fill).toBe("#ff0000");
    expect(text.style.fontFamily).toBe("Arial");
    expect(text.style.letterSpacing).toBe(2);
    expect(text.x).toBe(10);
  });

  test("follows its signals, zero and empty text included", async () => {
    const score = signal<any>(10);
    const color = signal("#ffffff");
    const text = await create({ text: score, color });
    expect(text.text).toBe("10");
    score.set(0);
    expect(text.text).toBe("0");
    score.set("");
    expect(text.text).toBe("");
    color.set("#00ff00");
    expect(text.style.fill).toBe("#00ff00");
  });

  test("two texts do not share their style", async () => {
    const box = await TestBed.createComponent(Container, {}, [
      h(BitmapText, { text: "a", size: 10 }),
      h(BitmapText, { text: "b", size: 40 }),
    ]);
    const sizes = box.props.children.map((child: any) => child.componentInstance.style.fontSize);
    expect(sizes).toEqual([10, 40]);
  });

  test("is hidden until its font file is loaded", async () => {
    let finish: (font: any) => void = () => {};
    vi.spyOn(Assets, "load").mockImplementation((() => new Promise((resolve) => (finish = resolve))) as any);
    const text = await create({ text: "42", font: "damage.fnt", fontFamily: "Arial" });
    expect(Assets.load).toHaveBeenCalledWith("damage.fnt");
    expect(text.renderable).toBe(false);
    finish({ fontFamily: "Damage" });
    await vi.waitFor(() => expect(text.renderable).toBe(true));
    expect(text.style.fontFamily).toBe("Damage");
  });

  test("keeps the last font when two of them load", async () => {
    const pending: Record<string, (font: any) => void> = {};
    vi.spyOn(Assets, "load").mockImplementation(((url: string) => new Promise((resolve) => (pending[url] = resolve))) as any);
    const font = signal("a.fnt");
    const text = await create({ text: "42", font });
    font.set("b.fnt");
    pending["b.fnt"]({ fontFamily: "B" });
    await vi.waitFor(() => expect(text.renderable).toBe(true));
    pending["a.fnt"]({ fontFamily: "A" });
    await Promise.resolve();
    expect(text.style.fontFamily).toBe("B");
  });

  test("is shown with another font when its file is missing", async () => {
    vi.spyOn(Assets, "load").mockRejectedValue(new Error("404"));
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const text = await create({ text: "42", font: "missing.fnt" });
    await vi.waitFor(() => expect(text.renderable).toBe(true));
    expect(error).toHaveBeenCalledWith(expect.stringContaining("missing.fnt"), expect.any(Error));
  });

  test("gives its size to the layout of its parent", async () => {
    const value = signal("1");
    const row = await TestBed.createComponent(Container, { display: "flex", width: 400, height: 50 }, [
      h(BitmapText, { text: value, size: 20 }),
    ]);
    const text = (row.props.children[0] as any).componentInstance;
    const small = text.layout.style.width;
    value.set("1000000");
    expect(text.layout.style.width).toBeGreaterThan(small);
  });
});
