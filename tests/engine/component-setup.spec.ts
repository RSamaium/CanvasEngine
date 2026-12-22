import { Container, h, mount } from "canvasengine";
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
});
