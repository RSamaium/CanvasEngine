import { cond, Container, createHotComponent, h, lazy, loop, signal } from "canvasengine";
import { describe, expect, test, vi } from "vitest";
import { TestBed } from "../../packages/core/testing";

const Item = (props: any) => h(Container, { x: props.x });

// Each one gives a flow instead of an element
const wrappers: [string, () => any][] = [
  ["a condition", () => (props: any) => cond(signal(true), () => h(Item, props))],
  ["a hot component", () => createHotComponent(`order-${Math.random()}`, Item as any)],
  ["a lazy component", () => lazy(async () => Item as any)],
];

const render = async (...children: any[]) => {
  const parent = await TestBed.createComponent(() => h(Container, {}, ...children));
  return () => (parent.componentInstance as any).children.map((child: any) => child.x);
};

describe.each(wrappers)("display order of %s", (_name, create) => {
  test("in a condition, before a static sibling", async () => {
    const Nested = create();
    const visible = signal(false);
    const xs = await render(
      h(Container, { x: 0 }),
      cond(visible, () => h(Nested, { x: 1 })),
      h(Container, { x: 2 })
    );
    visible.set(true);
    await vi.waitFor(() => expect(xs()).toEqual([0, 1, 2]));
    visible.set(false);
    await vi.waitFor(() => expect(xs()).toEqual([0, 2]));
    visible.set(true);
    await vi.waitFor(() => expect(xs()).toEqual([0, 1, 2]));
  });

  test("in a loop, when items are added and moved", async () => {
    const Nested = create();
    const items = signal([{ x: 2 }, { x: 3 }]);
    const xs = await render(
      loop(items as any, (item: any) => h(Nested, { x: item.x }), { track: (item: any) => item.x }) as any,
      h(Container, { x: 9 })
    );
    await vi.waitFor(() => expect(xs()).toEqual([2, 3, 9]));
    items.set([{ x: 1 }, { x: 2 }, { x: 3 }]);
    await vi.waitFor(() => expect(xs()).toEqual([1, 2, 3, 9]));
    items.set([{ x: 3 }, { x: 1 }, { x: 2 }]);
    await vi.waitFor(() => expect(xs()).toEqual([3, 1, 2, 9]));
  });

  test("in a loop alone in its parent", async () => {
    const Nested = create();
    const items = signal([{ x: 2 }]);
    const xs = await render(
      loop(items as any, (item: any) => h(Nested, { x: item.x }), { track: (item: any) => item.x }) as any
    );
    await vi.waitFor(() => expect(xs()).toEqual([2]));
    items.set([{ x: 1 }, { x: 2 }]);
    await vi.waitFor(() => expect(xs()).toEqual([1, 2]));
  });
});
