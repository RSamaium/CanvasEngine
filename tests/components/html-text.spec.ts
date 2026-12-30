import { afterEach, describe, expect, test, vi } from "vitest";
import { HTMLText, escapeHTML, signal } from "canvasengine";
import { TestBed } from "../../packages/core/testing";

afterEach(() => vi.restoreAllMocks());

const mount = async (props: any) => {
  const element = await TestBed.createComponent(HTMLText, props);
  const text = element.componentInstance as any;
  const step = () => element.props.context.tick.set({ timestamp: 0, deltaTime: 16, frame: 1, deltaRatio: 1 });
  return { text, step };
};

describe("HTMLText", () => {
  test("follows the signal of its text", async () => {
    const html = signal("You win <b>50 coins</b>");
    const { text } = await mount({ html });
    expect(text.text).toBe("You win <b>50 coins</b>");
    html.set("You win <b>60 coins</b><br>Bravo");
    expect(text.text).toBe("You win <b>60 coins</b><br/>Bravo");
    expect((await mount({ html: undefined })).text.text).toBe("");
  });

  test("takes the shortcuts, the style and the tags", async () => {
    const { text } = await mount({
      html: "<gold>50</gold>",
      color: "#ff0000",
      size: 30,
      fontFamily: "Georgia",
      style: { letterSpacing: 2 },
      tags: { gold: { fill: "#ffd166" } },
    });
    expect(text.style.cssStyle).toContain("div { color: #ff0000ff");
    expect(text.style).toMatchObject({ fontSize: 30, fontFamily: "Georgia", letterSpacing: 2 });
    expect(text.style.cssStyle).toContain("gold { color: #ffd166ff }");
  });

  test("a signal in the tags keeps the other tags", async () => {
    const fill = signal("#ffd166");
    const { text } = await mount({ html: "<a1>1</a1>", tags: { a1: { fill }, b1: { fill: "#00ff00" } } });
    fill.set("#ffffff");
    expect(text.style.cssStyle).toContain("a1 { color: #ffffffff }");
    expect(text.style.cssStyle).toContain("b1 { color: #00ff00ff }");
  });

  test("the width cuts the lines and does not stretch the letters", async () => {
    const width = signal(300);
    const { text } = await mount({ html: "A long text", width });
    expect(text.style).toMatchObject({ wordWrap: true, wordWrapWidth: 300 });
    width.set(200);
    expect(text.style.wordWrapWidth).toBe(200);
    expect(text.scale.x).toBe(1);
  });

  test("a change made while the browser draws is not lost", async () => {
    const html = signal("1");
    const { text, step } = await mount({ html });
    const real = text._gpuData;
    const drawing = { generatingTexture: true, currentKey: text.styleKey };
    text._gpuData = { 0: drawing };
    const update = vi.spyOn(text, "onViewUpdate");
    html.set("2");
    update.mockClear();
    step();
    expect(update).not.toHaveBeenCalled();
    drawing.generatingTexture = false;
    step();
    expect(update).toHaveBeenCalled();
    text._gpuData = real;
  });
});

test("escapeHTML shows the tags instead of reading them", () => {
  expect(escapeHTML(`<img src=x onerror="alert('1')"> & co`)).toBe(
    "&lt;img src=x onerror=&quot;alert(&#39;1&#39;)&quot;&gt; &amp; co",
  );
  expect(escapeHTML(undefined)).toBe("");
});
