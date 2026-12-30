import { describe, expect, test, vi } from "vitest";

describe("components by name", () => {
  test("a component of the page is registered by its import, the other ones by registerAllComponents", async () => {
    vi.resetModules();
    const { createComponent, isComponentRegistered } = await import("../../packages/core/src/engine/reactive");
    await import("../../packages/core/src/engine/bootstrap");
    expect(isComponentRegistered("Viewport")).toBe(false);
    expect(() => createComponent("Viewport")).toThrow(/Viewport is not registered.*registerAllComponents/);

    const { registerAllComponents } = await import("../../packages/core/src/engine/registerAll");
    const names = registerAllComponents();
    expect(names).toContain("Viewport");
    expect(names.filter((name) => !isComponentRegistered(name))).toEqual([]);
  });

  test("a Sprite in the DOM finds DOMSprite, which the game did not import", async () => {
    vi.resetModules();
    const { isComponentRegistered } = await import("../../packages/core/src/engine/reactive");
    const { DOMContainer } = await import("../../packages/core/src/components/DOMContainer");
    DOMContainer({});
    expect(isComponentRegistered("DOMSprite")).toBe(true);
  });
});
