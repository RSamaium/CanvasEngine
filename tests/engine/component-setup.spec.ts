import { computed, Container, effect, h, mount, signal } from "canvasengine";
import { describe, expect, test, vi } from "vitest";
import { TestBed } from "../../packages/core/testing";

describe("component setup", () => {
  test("keeps the hooks registered after creating a nested component", async () => {
    const calls: string[] = [];
    const Child = () => {
      mount(() => { calls.push("child"); });
      return h(Container);
    };
    const Parent = () => {
      mount(() => { calls.push("before"); });
      const child = h(Child);
      mount(() => { calls.push("after"); });
      return h(Container, {}, child);
    };

    await TestBed.createComponent(Parent);

    await vi.waitFor(() => expect([...calls].sort()).toEqual(["after", "before", "child"]));
  });

  test("restores the parent setup when a nested component throws", () => {
    const after = vi.fn();
    const Parent = () => {
      try {
        h(() => { throw new Error("nested"); });
      } catch {}
      mount(after);
      return h(Container);
    };

    expect((h(Parent) as any).effectMounts).toContain(after);
  });

  test("warns when mount is called outside of a component setup", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    mount(() => {});
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("outside of a component setup"));
    warn.mockRestore();
  });

  test("releases the computed values and effects of a component when it is destroyed", async () => {
    const position = signal(0);
    const seen = vi.fn();
    const Child = () => {
      effect(() => seen("child", position()));
      return h(Container);
    };
    const Parent = () => {
      const child = h(Child);
      // Created after the nested component: they still belong to the parent
      const x = computed(() => position() * 2);
      effect(() => seen("parent", x()));
      return h(Container, { x }, child);
    };

    const element = await TestBed.createComponent(Parent);
    position.set(1);
    expect(seen).toHaveBeenCalledWith("child", 1);
    expect(seen).toHaveBeenCalledWith("parent", 2);

    seen.mockClear();
    element.destroy();
    position.set(2);

    expect(seen).not.toHaveBeenCalled();
  });

  test("keeps the computed values created outside of the component", async () => {
    const position = signal(1);
    const shared = computed(() => position() * 2);
    const element = await TestBed.createComponent(() => h(Container, { x: shared }));

    element.destroy();
    position.set(2);

    expect(shared()).toBe(4);
  });
});
