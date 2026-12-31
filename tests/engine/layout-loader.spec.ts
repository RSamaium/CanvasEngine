import { Container } from "pixi.js";
import { Canvas, Container as Box, Rect, Text, bootstrapCanvas, h, signal } from "canvasengine";
import { describe, expect, test, vi } from "vitest";
import { layoutsReady, loadLayoutWhenNeeded, registerRenderer } from "../../packages/core/src/engine/layoutLoader";
import { pending, requestTransformedLayouts } from "../../packages/core/src/engine/layoutPlaceholder";

const network = vi.hoisted(() => ({ offline: true, loads: 0 }));
vi.mock("../../packages/core/src/engine/yoga", async (original) => {
  const { ensureYoga } = await original<typeof import("../../packages/core/src/engine/yoga")>();
  return {
    ensureYoga: async () => {
      network.loads++;
      if (network.offline) throw new Error("offline");
      return ensureYoga();
    },
  };
});

const box = (layout?: object) => {
  const container = new Container() as any;
  if (layout) container.layout = layout;
  return container;
};

const mount = async (children: any) => {
  const root = document.createElement("div");
  const { app } = await bootstrapCanvas(root, () => h(Canvas, { tickStart: false, width: "100%", height: "100%" }, children));
  return app.stage as any;
};

/** One story, as in a page: PixiJS keeps the state from one test to the next. */
describe("layout loaded when needed", () => {
  test("a game made of plain containers does not load it", async () => {
    const stage = await mount([h(Box, { x: 5 }, [h(Rect, { width: 10, height: 10, color: "red" }), h(Text, { text: "a" })]), h(Box)]);
    await layoutsReady();
    expect(network.loads).toBe(0);
    expect(stage.children[0].culled).toBe(false);
    expect(stage.children[0].needsLayoutLibrary()).toBe(false);
  });

  test.each([
    ["a size", { width: 100 }],
    ["a percentage", { height: "50%" }],
    ["a flex container", { flexDirection: "column" }],
    ["a margin", { margin: 10 }],
    ["a place from the right", { right: 0 }],
    ["a scale", { scale: 2 }],
    ["a rotation", { angle: 10 }],
  ])("%s needs it", async (_name, props) => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const stage = await mount([h(Box, props)]);
    expect(stage.children[0].needsLayoutLibrary()).toBe(true);
    consoleError.mockRestore();
  });

  test("when it cannot be loaded, the elements are shown", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const container = box({ width: 10 });
    expect(container.culled).toBe(true);
    await layoutsReady();
    expect(consoleError).toHaveBeenCalledWith(expect.stringContaining("layout library"), expect.anything());
    expect(container.culled).toBe(false);
    container.destroy();
    expect(pending.has(container)).toBe(false);
    consoleError.mockRestore();
  });

  test("a container scaled by the code of the game needs it", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const stage = await mount([h(Box)]);
    await layoutsReady();
    const loads = network.loads;
    requestTransformedLayouts();
    stage.children[0].scale.set(2);
    requestTransformedLayouts();
    requestTransformedLayouts();
    await layoutsReady();
    expect(network.loads).toBe(loads + 1);
    consoleError.mockRestore();
  });

  test("applies all that was asked, on the renderers already there", async () => {
    network.offline = false;
    await loadLayoutWhenNeeded();
    const runner = () => ({ items: [] as any[], add(item: any) { this.items.push(item); } });
    const renderer = { _systemsHash: {}, runners: { prerender: runner(), destroy: runner() } } as any;
    await registerRenderer(renderer, { throttle: 0 });
    expect(renderer.layout).toBeUndefined();

    const width = signal<any>(undefined);
    const stage = await mount([h(Box), h(Box, { width })]);
    const plain = stage.children[0];
    expect(plain.layout?.yoga).toBeUndefined();

    const child = box({ width: 10, height: 30 });
    const root = box({ width: 200, height: 100, flexDirection: "row", gap: 10 });
    const first = box({ width: 50, height: 30 });
    const cancelled = box({ width: 10 });
    const destroyed = box({ width: 10 });
    root.addChild(first, child);
    child.layout = { width: 60 };
    cancelled.layout = null;
    destroyed.destroy();
    width.set(40);
    expect([root.culled, cancelled.culled, plain.culled]).toEqual([true, false, false]);

    await layoutsReady();
    expect([root.culled, stage.children[1].culled]).toEqual([false, false]);
    expect(plain.layout.yoga).toBeDefined();
    expect(cancelled.layout).toBeNull();
    expect(renderer.runners.prerender.items).toContain(renderer.layout);
    renderer.layout.prerender({ container: root });
    expect(child.layout.computedLayout).toMatchObject({ left: 60, width: 60, height: 30 });

    // From now on, a layout is there at once
    expect(box({ width: 5 }).layout.yoga).toBeDefined();
  });
});
