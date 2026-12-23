import { beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { Container } from "pixi.js";
import * as layoutModule from "../../packages/core/node_modules/@pixi/layout/dist/index.mjs";
import { ensureYoga } from "../../packages/core/src/engine/yoga";
import { installLayoutIdlePatch } from "../../packages/core/src/engine/layoutIdlePatch";

describe("layout pass", () => {
  let system: any;
  let root: Container;
  let visits: ReturnType<typeof vi.spyOn>;

  beforeAll(async () => {
    await ensureYoga();
    installLayoutIdlePatch(layoutModule as any);
  });

  beforeEach(() => {
    system = new (layoutModule as any).LayoutSystem();
    system._throttle = 0;
    root = new Container();
    visits = vi.spyOn(system, "updateLayout");
  });

  const row = (parent: Container, width = 100) => {
    const flex = new Container();
    flex.layout = { width, height: 20, flexDirection: "row" };
    const items = [0, 1].map(() => {
      const item = new Container();
      item.layout = { width: 30, height: 10 };
      flex.addChild(item);
      return item;
    });
    parent.addChild(flex);
    return { flex, items };
  };
  const left = (container: Container) => (container.layout as any).computedLayout.left;
  const pass = () => {
    visits.mockClear();
    system.prerender({ container: root });
  };

  test("lays out a new tree, then leaves the scene alone while nothing changes", () => {
    const { items } = row(root);
    for (let i = 0; i < 50; i++) root.addChild(new Container());

    pass();
    expect(left(items[1])).toBe(30);

    pass();
    expect(visits).not.toHaveBeenCalled();
  });

  test("applies a changed style, a removed child and a hidden child", () => {
    const { flex, items } = row(root);
    pass();

    items[0].layout = { width: 50 };
    pass();
    expect(left(items[1])).toBe(50);

    items[0].visible = false;
    pass();
    expect(left(items[1])).toBe(0);

    items[0].visible = true;
    pass();
    expect(left(items[1])).not.toBe(left(items[0]));

    flex.removeChild(items[0]);
    pass();
    expect(left(items[1])).toBe(0);
  });

  test("follows the size of an element sized by its content", () => {
    const { flex, items } = row(root);
    const content = new Container();
    let width = 12;
    Object.defineProperty(content, "getLocalBounds", {
      value: () => ({ x: 0, y: 0, width, height: 8, minX: 0, minY: 0, maxX: width, maxY: 8 }),
    });
    content.layout = { width: "intrinsic", height: "intrinsic", isLeaf: true };
    flex.addChildAt(content, 0);
    pass();
    expect(left(items[0])).toBe(12);

    width = 24;
    pass();
    expect(left(items[0])).toBe(24);
  });

  test("lays out a tree changed while it was hidden once it is shown", () => {
    const page = new Container();
    root.addChild(page);
    const { items } = row(page);
    pass();

    page.visible = false;
    items[0].layout = { width: 50 };
    pass();
    expect(visits).not.toHaveBeenCalled();
    expect(left(items[1])).toBe(30);

    page.visible = true;
    pass();
    expect(left(items[1])).toBe(50);
  });

  test("ignores the layouts of another scene and the destroyed ones", () => {
    row(new Container());
    const { flex } = row(root);
    pass();
    pass();
    expect(visits).not.toHaveBeenCalled();

    flex.destroy({ children: true });
    pass();
    expect(() => pass()).not.toThrow();
    expect(visits).not.toHaveBeenCalled();
  });
});
