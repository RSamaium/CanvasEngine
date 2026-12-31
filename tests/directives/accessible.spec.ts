import { describe, expect, test, vi } from "vitest";
import { Button, Container, Sprite, Text, signal } from "canvasengine";
import { TestBed } from "../../packages/core/testing";

const wait = () => new Promise((resolve) => setTimeout(resolve, 0));

/** The tags placed over the canvas, once the Tab key is used. */
const mount = async (component: any, props: any) => {
  const element = await TestBed.createComponent(component, props);
  await wait();
  const app = TestBed.lastApp as any;
  const system = app.renderer.accessibility;
  const render = () => {
    system._isRunningTests = true;
    app.render();
  };
  render();
  const instance = element.componentInstance as any;
  return { instance, render, app, tag: () => instance._accessibleDiv as HTMLElement };
};

describe("accessible", () => {
  test("a string is the title", async () => {
    const { tag } = await mount(Container, { accessible: "Open the chest", click: () => {} });
    expect(tag().title).toBe("Open the chest");
    expect(tag().tagName).toBe("BUTTON");
  });

  test("true uses the text of the element", async () => {
    const { tag } = await mount(Text, { text: "Chapter 1", accessible: true });
    expect(tag().title).toBe("Chapter 1");
  });

  test("the other options reach the tag", async () => {
    const { tag } = await mount(Container, {
      accessible: { title: "Play", hint: "Start a new game", tabIndex: 3, type: "div", text: "Play now", disabled: true },
      click: () => {},
    });
    expect(tag().tagName).toBe("DIV");
    expect(tag().getAttribute("aria-label")).toBe("Start a new game");
    expect(tag().getAttribute("aria-disabled")).toBe("true");
    expect(tag().tabIndex).toBe(3);
    expect(tag().textContent).toBe("Play now");
  });

  test("signals change a tag already there", async () => {
    const life = signal("Life: 3");
    const { tag } = await mount(Container, { accessible: { title: life, hint: "Hearts" } });
    life.set("Life: 2");
    expect(tag().title).toBe("Life: 2");
    expect(tag().getAttribute("aria-label")).toBe("Hearts");
  });

  test("can be turned off, and leaves no trace on the tag", async () => {
    const accessible = signal<any>(true);
    const { instance, render, tag } = await mount(Container, { accessible });
    expect(tag()).toBeTruthy();
    accessible.set(false);
    render();
    expect(instance.accessible).toBe(false);
    expect(tag() === null).toBe(true);
  });

  test("the tags let the mouse go through, and stay when it moves", async () => {
    const { tag, render } = await mount(Container, { accessible: "Chest", click: () => {} });
    expect(tag().style.pointerEvents).toBe("none");
    const move = new MouseEvent("mousemove");
    Object.defineProperty(move, "movementX", { value: 5 });
    document.dispatchEvent(move);
    render();
    expect(tag().title).toBe("Chest");
  });

  test("an element without the prop stays unknown to screen readers", async () => {
    const { instance } = await mount(Sprite, {});
    expect(instance.accessible).toBe(false);
  });
});

describe("Button", () => {
  test("its text is its title, and it says when it is disabled", async () => {
    const disabled = signal(false);
    const text = signal("Play");
    const { tag } = await mount(Button, { text, disabled, accessible: true });
    expect(tag().title).toBe("Play");
    text.set("Continue");
    disabled.set(true);
    expect(tag().title).toBe("Continue");
    expect(tag().getAttribute("aria-disabled")).toBe("true");
  });

  test("Enter on its tag clicks it once", async () => {
    const click = vi.fn();
    const { tag } = await mount(Button, { text: "Play", click, accessible: { title: "Start the game", tabIndex: 1 } });
    expect(tag().title).toBe("Start the game");
    expect(tag().tabIndex).toBe(1);
    tag().click();
    expect(click).toHaveBeenCalledTimes(1);
  });
});
