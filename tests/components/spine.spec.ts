import fs from "node:fs";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { Assets, Cache, Texture, TextureSource } from "pixi.js";
import { SpineTexture, TextureAtlas } from "../../packages/spine/node_modules/@esotericsoftware/spine-pixi-v8";
import { signal } from "canvasengine";
import { Spine } from "../../packages/spine/src";
import { TestBed } from "../../packages/core/testing";

const folder = "sample/public/spine/";

beforeEach(() => {
  vi.spyOn(Assets, "load").mockImplementation((async (files: string[]) => {
    for (const file of files) {
      if (file.includes("missing")) throw new Error("404");
      if (Cache.has(file)) continue;
      const text = fs.readFileSync(folder + "robot" + file.slice(file.lastIndexOf(".")), "utf8");
      if (file.endsWith(".json")) {
        Cache.set(file, JSON.parse(text));
        continue;
      }
      const atlas = new TextureAtlas(text);
      atlas.pages.forEach((page: any) =>
        page.setTexture(SpineTexture.from(new Texture({ source: new TextureSource({ width: 256, height: 64 }) }).source)),
      );
      Cache.set(file, atlas);
    }
  }) as any);
});
afterEach(() => vi.restoreAllMocks());

const mount = async (props: any = {}) => {
  let spine: any;
  const element = await TestBed.createComponent(Spine as any, {
    skeleton: "robot.json",
    atlas: "robot.atlas",
    onReady: (object: any) => (spine = object),
    ...props,
  });
  let frame = 0;
  const step = (deltaTime: number) =>
    element.props.context.tick.set({ timestamp: 0, deltaTime, frame: ++frame, deltaRatio: 1 });
  if (!props.skeleton) await vi.waitFor(() => expect(spine).toBeTruthy());
  const bone = (name: string) => spine.skeleton.findBone(name).pose.rotation;
  const image = (name: string) => spine.skeleton.findSlot(name).pose.attachment?.path;
  return { element, step, bone, image, spine: () => spine };
};

describe("Spine", () => {
  test("plays an animation with the time of the game, at its speed", async () => {
    const { step, bone } = await mount({ animation: "walk", speed: 2 });
    expect(bone("leg-front")).toBeCloseTo(-32);
    step(150);
    expect(bone("leg-front")).toBeCloseTo(32);
  });

  test("goes from an animation to the next one little by little", async () => {
    const animation = signal("walk");
    const { step, bone } = await mount({ animation, mix: 0.2 });
    animation.set("idle");
    step(0);
    expect(Math.abs(bone("leg-front"))).toBeGreaterThan(25);
    step(100);
    const half = Math.abs(bone("leg-front"));
    step(150);
    step(1);
    expect(half).toBeGreaterThan(0);
    expect(bone("leg-front")).toBeCloseTo(0);
  });

  test("stops with playing and with freeze", async () => {
    const playing = signal(false);
    const freeze = signal(false);
    const { step, bone } = await mount({ animation: "walk", playing, freeze });
    step(300);
    expect(bone("leg-front")).toBeCloseTo(-32);
    playing.set(true);
    freeze.set(true);
    step(300);
    expect(bone("leg-front")).toBeCloseTo(-32);
    freeze.set(false);
    step(300);
    expect(bone("leg-front")).toBeCloseTo(32);
  });

  test("changes its skin, even when it does not play", async () => {
    const skin = signal<any>("default");
    const { image } = await mount({ animation: "idle", playing: false, skin });
    expect(image("body")).toBe("body");
    skin.set("armor");
    expect([image("body"), image("arm-front")]).toEqual(["armor-body", "arm"]);
    skin.set("default");
    expect(image("body")).toBe("body");
  });

  test("wears several skins together", async () => {
    const { image } = await mount({ skin: ["default", "armor"] });
    expect([image("head"), image("leg-front")]).toEqual(["armor-head", "leg"]);
  });

  test("tells the events and the end, and can change the animation from there", async () => {
    const animation = signal("attack");
    const onEvent = vi.fn();
    const onComplete = vi.fn(() => animation.set("idle"));
    const { step, spine, image } = await mount({ animation, loop: false, onEvent, onComplete });
    expect(image("sword")).toBe("sword");
    step(400);
    expect(onEvent.mock.calls.map(([event]) => event.data.name)).toEqual(["hit"]);
    step(300);
    expect(onComplete).toHaveBeenCalledExactlyOnceWith("attack");
    step(300);
    expect(spine().state.tracks[0].animation.name).toBe("idle");
    expect(image("sword")).toBeUndefined();
  });

  test("a wrong name is explained, and stops nothing", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const animation = signal("fly");
    const { bone } = await mount({ animation, skin: "gold" });
    expect(warn.mock.calls.flat().join(" ")).toMatch(/no skin "gold".*"armor".*no animation "fly".*"idle", "walk", "attack"/);
    animation.set("walk");
    expect(bone("leg-front")).toBeCloseTo(-32);
  });

  test("a file which cannot be loaded is explained", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    await mount({ skeleton: "missing.json" });
    await vi.waitFor(() => expect(error).toHaveBeenCalled());
    expect(error.mock.calls[0][0]).toMatch(/cannot load "missing.json".*same version of Spine/);
  });

  test("destroys the skeleton with the element", async () => {
    const { element, spine, step } = await mount({ animation: "walk" });
    element.destroy();
    await vi.waitFor(() => expect(spine().destroyed).toBe(true));
    expect(() => step(100)).not.toThrow();
  });
});
