import fs from "node:fs";
import path from "node:path";
import { describe, expect, test, vi } from "vitest";

// These tests read the engine again from its files, which is slow on a busy computer
describe("components by name", { timeout: 20_000 }, () => {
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

  /** The names given to `registerComponent` in the sources of a package. */
  const registeredIn = (folder: string) =>
    (fs.readdirSync(folder, { recursive: true }) as string[])
      .filter((file) => file.endsWith(".ts"))
      .flatMap((file) => [...fs.readFileSync(path.join(folder, file), "utf8").matchAll(/registerComponent\(\s*["'](\w+)["']/g)])
      .map(([, name]) => name);

  test("registerAllComponents knows each component of the engine", async () => {
    const { registerAllComponents } = await import("../../packages/core/src/engine/registerAll");
    const names = new Set(registeredIn("packages/core/src/components"));
    expect(registerAllComponents().sort()).toEqual([...names].sort());
  });

  test("the compiler knows each component which the presets only create by its name", async () => {
    const { PRESET_NAMES } = await import("../../packages/compiler/src/by-name");
    const { registerAllPresets } = await import("../../packages/presets/src/registerAll");
    const { isComponentRegistered } = await import("canvasengine");
    const names = new Set(registeredIn("packages/presets/src"));
    expect([...PRESET_NAMES].sort()).toEqual([...names].sort());
    registerAllPresets();
    expect([...names].filter((name) => !isComponentRegistered(name))).toEqual([]);
  });
});
