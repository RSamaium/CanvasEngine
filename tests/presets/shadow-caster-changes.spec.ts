import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { Container, Sprite, Texture } from "pixi.js";

/** The hook of the preset, called with a scene made of real Pixi objects. */
let start: ((element: any) => () => void) | undefined;
vi.mock("canvasengine", async (importOriginal) => ({
  ...(await importOriginal<any>()),
  mount: (fn: any) => { start = fn; },
  h: () => null,
  useProps: (props: any) => props,
}));
const { SpriteShadows } = await import("../../packages/presets/src/SpriteShadows");

let scene: Container;
let hero: Sprite;
let frame: () => void;
let stop: () => void;

/** The shadow that shows, apart from the contact shadow. */
const shadow = () =>
  (scene.children.find((child) => child !== hero)?.children as Sprite[] | undefined)?.find((child) => child.visible);

beforeEach(() => {
  scene = new Container();
  hero = new Sprite(Texture.WHITE);
  hero.scale.set(40);
  hero.position.set(100, 100);
  (hero as any).shadowCaster = { height: 60, footAnchor: { x: 0.5, y: 1 }, contactAlpha: 0 };
  scene.addChild(hero);
  // One scan a second: only the first frame of these tests is one
  SpriteShadows({ scanHz: 1, lights: [], ambientLight: { x: -1, y: 0, z: 100, intensity: 1 } });
  stop = start!({
    props: { context: { app: () => ({}), viewport: scene, tick: { observable: { subscribe: (fn: any) => {
      frame = () => fn({ value: { deltaTime: 17 } });
      return { unsubscribe: () => {} };
    } } } } },
  });
  frame();
});
afterEach(() => stop());

describe("a caster that changes between two scans", () => {
  test("its shadow follows on the next frame: an animation drawn in other cells has other feet and another scale", () => {
    const before = { x: shadow()!.x, y: shadow()!.y };

    // The same feet on the screen, in cells half as large shown twice as big
    hero.scale.set(80);
    hero.position.set(80, 60);
    (hero as any).shadowCaster = { height: 60, footAnchor: { x: 0.5, y: 1 }, contactAlpha: 0 };
    frame();
    expect(shadow()!.x).toBeCloseTo(before.x);
    expect(shadow()!.y).toBeCloseTo(before.y);

    (hero as any).shadowCaster = { height: 60, footAnchor: { x: 0.5, y: 0.5 }, contactAlpha: 0 };
    frame();
    expect(shadow()!.y).toBeCloseTo(before.y - 40);
  });

  test("its shadow goes as soon as it is switched off", () => {
    expect(shadow()).toBeDefined();
    (hero as any).shadowCaster = { enabled: false };
    frame();
    expect(shadow()).toBeUndefined();
  });
});
