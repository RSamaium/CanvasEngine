import { afterEach, describe, expect, test, vi } from "vitest";
import { Text, signal } from "canvasengine";
import { TestBed } from "../../packages/core/testing";

afterEach(() => vi.restoreAllMocks());

const mount = async (props: any) => {
  const element = await TestBed.createComponent(Text, props);
  const text = element.componentInstance as any;
  let frame = 0;
  const step = (deltaTime = 16) =>
    element.props.context.tick.set({ timestamp: 0, deltaTime, frame: ++frame, deltaRatio: 1 });
  const homes = () => (text.children[0]?.children ?? []) as any[];
  const letters = () => homes().map((home) => home.children[0]);
  const render = () => (TestBed as any).lastApp.render();
  return { text, step, homes, letters, render };
};

describe("Text letters", () => {
  test("a text without letters is drawn as before", async () => {
    const { text, homes } = await mount({ text: "Hello" });
    expect(text.renderPipeId).toBe("text");
    expect(homes()).toHaveLength(0);
  });

  test("makes one object by letter, without the spaces", async () => {
    const { text, letters, render } = await mount({ text: "Hi you", letters: "wave", size: 30 });
    expect(letters().map((letter) => letter.text)).toEqual(["H", "i", "y", "o", "u"]);
    expect(letters()[0].style === text.style).toBe(true);
    render();
  });

  test("puts the letters in order, and the lines under each other", async () => {
    const { homes } = await mount({ text: "abc\nde", letters: "wave" });
    const [a, b, c, d, e] = homes();
    expect(a.x).toBeLessThan(b.x);
    expect(b.x).toBeLessThan(c.x);
    expect(d.x).toBeLessThan(e.x);
    expect(d.y).toBeGreaterThan(a.y);
  });

  test("keeps the size of the text", async () => {
    const plain = (await mount({ text: "Hello", size: 30 })).text;
    const { width, height } = plain;
    const { text } = await mount({ text: "Hello", size: 30, letters: "wave" });
    expect([text.width, text.height]).toEqual([width, height]);
  });

  test("calls a function with the letter, its index and the time in seconds", async () => {
    const effect = vi.fn((letter: any, index: number, time: number) => {
      letter.y += index + time;
    });
    const { step, letters } = await mount({ text: "a b", letters: effect });
    step(500);
    step(500);
    // Put back before each call: nothing adds up. The space has its index too.
    expect(letters().map((letter) => letter.y)).toEqual([1, 3]);
    expect(effect.mock.calls.at(-1)!.slice(1)).toEqual([2, 1]);
  });

  test("each effect changes the letters", async () => {
    for (const effect of ["shake", "wave", "bounce", "pulse", "rainbow"]) {
      const { step, letters } = await mount({ text: "abcdef", letters: effect });
      step(300);
      const moved = letters().some((l) => l.x !== 0 || l.y !== 0 || l.scale.x !== 1 || l.tint !== 0xffffff);
      expect(moved, effect).toBe(true);
    }
  });

  test("an amplitude of 0 does not move", async () => {
    const { step, letters } = await mount({ text: "abc", letters: { effect: "shake", amplitude: 0 } });
    step();
    expect(letters().every((l) => Math.abs(l.x) + Math.abs(l.y) === 0)).toBe(true);
  });

  test("follows the text, and keeps the letters already there", async () => {
    const value = signal("ab");
    const { step, letters, render } = await mount({ text: value, letters: "wave" });
    const [first] = letters();
    render();
    value.set("abcd");
    step();
    render();
    expect(letters().map((l) => l.text)).toEqual(["a", "b", "c", "d"]);
    expect(letters()[0] === first).toBe(true);
    value.set("");
    step();
    render();
    expect(letters()).toHaveLength(0);
  });

  test("can be turned on and off by a signal", async () => {
    const effect = signal<any>(null);
    const { text, homes, step, render } = await mount({ text: "abc", letters: effect });
    render();
    effect.set("shake");
    expect(homes()).toHaveLength(3);
    step();
    render();
    effect.set(null);
    expect(text.children).toHaveLength(0);
    expect(text.renderPipeId).toBe("text");
    render();
  });

  test("comes with typewriter", async () => {
    const { step, letters } = await mount({ text: "Hello", letters: "wave", typewriter: { speed: 1 } });
    const before = letters().length;
    step();
    step();
    expect(letters()).toHaveLength(before + 2);
    for (let i = 0; i < 5; i++) step();
    expect(letters().map((l) => l.text).join("")).toBe("Hello");
  });

  test("an unknown effect gives a warning and draws the text", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { text } = await mount({ text: "abc", letters: "explode" });
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('"explode"'));
    expect(text.renderPipeId).toBe("text");
  });
});
