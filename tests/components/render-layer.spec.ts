import { afterEach, describe, expect, test, vi } from "vitest";
import { Container, Rect, RenderLayer, Viewport, cond, h, loop, signal } from "canvasengine";
import { TestBed } from "../../packages/core/testing";

afterEach(() => vi.restoreAllMocks());

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const rect = (props: any) => h(Rect, { width: 10, height: 10, color: "red", ...props });
const mount = async (children: any[]) => {
  const element = await TestBed.createComponent(Container, {}, children);
  await settle();
  return element;
};
const instances = (element: any) => element.componentInstance.children as any[];
const same = (a: any[], b: any[]) => a.length === b.length && a.every((item, index) => item === b[index]);
const layerOf = (component: any) => component.children[0];

describe("RenderLayer", () => {
  test("draws the elements at its place, and leaves them in their parent", async () => {
    const root = await mount([
      h(Container, { x: 50, y: 20 }, rect({ x: 5, layer: "labels" })),
      rect({}),
      h(RenderLayer, { name: "labels" }),
    ]);
    const [group, , layer] = instances(root);
    const label = group.children[0];
    expect(same(layerOf(layer).renderLayerChildren, [label])).toBe(true);
    expect(label.parent === group).toBe(true);
    expect(label.getGlobalPosition()).toMatchObject({ x: 55, y: 20 });
  });

  test("can be declared before the elements", async () => {
    const root = await mount([h(RenderLayer, { name: "labels" }), rect({ layer: "labels" })]);
    const [layer, label] = instances(root);
    expect(same(layerOf(layer).renderLayerChildren, [label])).toBe(true);
  });

  test("follows a signal from a layer to another, and out of them", async () => {
    const name = signal<string | undefined>("low");
    const root = await mount([rect({ layer: name }), h(RenderLayer, { name: "low" }), h(RenderLayer, { name: "high" })]);
    const [label, low, high] = instances(root);
    expect(same(layerOf(low).renderLayerChildren, [label])).toBe(true);
    name.set("high");
    expect(same(layerOf(low).renderLayerChildren, [])).toBe(true);
    expect(same(layerOf(high).renderLayerChildren, [label])).toBe(true);
    name.set(undefined);
    expect(same(layerOf(high).renderLayerChildren, [])).toBe(true);
    expect(label.parentRenderLayer === null).toBe(true);
  });

  test("the elements are drawn at their own place while the layer is not there", async () => {
    const shown = signal(false);
    const root = await mount([rect({ layer: "labels" }), cond(shown, () => h(RenderLayer, { name: "labels" }))]);
    const label = instances(root)[0];
    expect(label.parentRenderLayer === null).toBe(true);
    shown.set(true);
    await settle();
    expect(label.parentRenderLayer === null).toBe(false);
    shown.set(false);
    await settle();
    expect(label.parentRenderLayer === null).toBe(true);
    shown.set(true);
    await settle();
    expect(label.parentRenderLayer === null).toBe(false);
  });

  test("forgets the elements which are removed", async () => {
    const items = signal([1, 2, 3]);
    const root = await mount([
      h(RenderLayer, { name: "labels" }),
      loop(items, (item: any) => rect({ x: item, layer: "labels" }), { track: (item: any) => item } as any),
    ]);
    const layer = layerOf(instances(root)[0]);
    expect(layer.renderLayerChildren.map((child: any) => child.x)).toEqual([1, 2, 3]);
    items.set([3, 1]);
    await settle();
    expect(layer.renderLayerChildren.map((child: any) => child.x).sort()).toEqual([1, 3]);
  });

  test("takes back an element moved out of the scene and into it again", async () => {
    const root = await mount([rect({ layer: "labels" }), h(RenderLayer, { name: "labels" })]);
    const [label, layer] = instances(root);
    const parent = label.parent;
    parent.removeChild(label);
    expect(same(layerOf(layer).renderLayerChildren, [])).toBe(true);
    parent.addChild(label);
    expect(same(layerOf(layer).renderLayerChildren, [label])).toBe(true);
  });

  test("sorts its elements when asked to", async () => {
    const root = await mount([
      rect({ zIndex: 5, layer: "labels" }),
      rect({ zIndex: 1, layer: "labels" }),
      h(RenderLayer, { name: "labels", sortableChildren: true }),
    ]);
    const layer = layerOf(instances(root)[2]);
    layer.sortRenderLayerChildren();
    expect(layer.renderLayerChildren.map((child: any) => child.zIndex)).toEqual([1, 5]);
  });

  test("two layers with the same name give a warning", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await mount([h(RenderLayer, { name: "labels" }), h(RenderLayer, { name: "labels" })]);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('the name "labels"'));
  });

  test("warns when an element has another camera than the layer", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const inside = await mount([
      h(Viewport, { worldWidth: 500, worldHeight: 500 }, [rect({ layer: "a" }), h(RenderLayer, { name: "a" })]),
    ]);
    const { viewport } = instances(inside)[0] as any;
    viewport.children.at(-1).onRender();
    expect(warn).not.toHaveBeenCalledWith(expect.stringContaining("wrong place"));

    const outside = await mount([
      h(Viewport, { worldWidth: 500, worldHeight: 500 }, [rect({ layer: "b" })]),
      h(RenderLayer, { name: "b" }),
    ]);
    const layer = instances(outside).at(-1);
    layer.onRender();
    layer.onRender();
    expect(warn.mock.calls.filter(([text]) => String(text).includes("wrong place"))).toHaveLength(1);
  });
});
