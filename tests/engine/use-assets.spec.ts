import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { Assets } from "pixi.js";

const howls = vi.hoisted(() => [] as any[]);
vi.mock("howler", () => ({
  Howler: {},
  Howl: class {
    constructor(public options: any) {
      howls.push(this);
    }
  },
}));

import { preloadAssets, useAssets } from "../../packages/core/src/hooks/useAssets";

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
let pending: Record<string, { resolve: (asset: any) => void; reject: (error: any) => void; progress?: (value: number) => void }>;

beforeEach(() => {
  pending = {};
  howls.length = 0;
  vi.spyOn(Assets, "load").mockImplementation(((url: string, progress: any) =>
    new Promise((resolve, reject) => {
      pending[url] = { reject, progress, resolve: (asset) => (Assets.cache.set(url, asset), resolve(asset)) };
    })) as any);
});

afterEach(() => {
  vi.restoreAllMocks();
  Assets.cache.reset();
});

describe("useAssets", () => {
  test("loads images and sounds, and tells where it is", async () => {
    const forest = useAssets({ map: "forest.webp", music: "music/forest.mp3?v=2" });
    expect([forest.ready(), forest.progress()]).toEqual([false, 0]);
    const map = { texture: true };
    pending["forest.webp"].resolve(map);
    await settle();
    expect([forest.ready(), forest.progress()]).toEqual([false, 0.5]);
    howls[0].options.onload();
    await settle();
    expect([forest.ready(), forest.progress()]).toEqual([true, 1]);
    expect(forest.assets.map === map).toBe(true);
    expect(forest.assets.music === howls[0]).toBe(true);
    expect((await forest.loaded) === forest.assets).toBe(true);
  });

  test("follows the progress of a file, without reaching the end too early", async () => {
    const forest = useAssets({ map: "a.json" });
    pending["a.json"].progress!(0.5);
    expect(forest.progress()).toBe(0.5);
    pending["a.json"].progress!(1);
    expect(forest.progress()).toBeLessThan(1);
    expect(forest.ready()).toBe(false);
    pending["a.json"].resolve({});
    await forest.loaded;
    expect(forest.progress()).toBe(1);
  });

  test("keeps the order of a list", async () => {
    const forest = useAssets({ tiles: ["1.png", "2.png"] });
    pending["2.png"].resolve("two");
    pending["1.png"].resolve("one");
    expect(await forest.loaded).toEqual({ tiles: ["one", "two"] });
  });

  test("a missing file does not block the game", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const forest = useAssets({ map: "missing.webp", hero: "hero.png" });
    pending["missing.webp"].reject(new Error("404"));
    pending["hero.png"].resolve("hero");
    await forest.loaded;
    expect(forest.ready()).toBe(true);
    expect(forest.progress()).toBe(1);
    expect(forest.failed()).toEqual(["missing.webp"]);
    expect(forest.assets).toEqual({ map: undefined, hero: "hero" });
  });

  test("is ready at once when everything is already loaded, or for an empty list", async () => {
    const first = useAssets({ map: "forest.webp" });
    pending["forest.webp"].resolve("map");
    await first.loaded;
    const second = useAssets({ map: "forest.webp" });
    expect([second.ready(), second.progress(), second.assets.map]).toEqual([true, 1, "map"]);
    expect(Assets.load).toHaveBeenCalledTimes(1);
    expect([useAssets({}).ready(), useAssets({}).progress()]).toEqual([true, 1]);
  });
});

describe("preloadAssets", () => {
  test("loads one file at a time, and goes on after a failure", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const done = preloadAssets({ map: "cave.webp", tiles: ["x.png", "y.png"] });
    await settle();
    expect(Object.keys(pending)).toEqual(["cave.webp"]);
    pending["cave.webp"].reject(new Error("404"));
    await settle();
    expect(Object.keys(pending)).toEqual(["cave.webp", "x.png"]);
    pending["x.png"].resolve(1);
    await settle();
    pending["y.png"].resolve(1);
    await done;
  });

  test("waits for what the player needs now", async () => {
    const now = useAssets({ map: "forest.webp" });
    const later = preloadAssets(["cave.webp"]);
    await settle();
    expect(Object.keys(pending)).toEqual(["forest.webp"]);
    pending["forest.webp"].resolve(1);
    await now.loaded;
    await settle();
    expect(Object.keys(pending)).toEqual(["forest.webp", "cave.webp"]);
    pending["cave.webp"].resolve(1);
    await later;
    expect(useAssets({ map: "cave.webp" }).ready()).toBe(true);
  });
});
