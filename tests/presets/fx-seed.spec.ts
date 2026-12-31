import { afterEach, describe, expect, test, vi } from "vitest";
import { Container } from "pixi.js";
import { FX_PRESETS, FxRuntime } from "../../packages/presets/src/fx";

/** The particles of a `hitSpark` which starts at the date `now`. */
const play = (now: number, options: { seed?: number } = {}) => {
  vi.spyOn(Date, "now").mockReturnValue(now);
  const container = new Container();
  const runtime = new FxRuntime(options);
  runtime.spawn(container, FX_PRESETS.hitSpark);
  runtime.update(16);
  return container.children.map(({ x, y, rotation }) => [x, y, rotation]);
};

const mockRandom = (value: number) => vi.spyOn(Math, "random").mockReturnValue(value);

describe("Fx seed", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  test("plays the same effect again with the same Math.random(), whatever the date", () => {
    mockRandom(0.25);
    expect(play(2_000)).toEqual(play(1_000));
  });

  test("varies with Math.random()", () => {
    mockRandom(0.25);
    const first = play(1_000);
    mockRandom(0.75);
    expect(play(1_000)).not.toEqual(first);
  });

  test("the seed option gives the same effect, whatever Math.random()", () => {
    mockRandom(0.25);
    const first = play(1_000, { seed: 7 });
    mockRandom(0.75);
    expect(play(2_000, { seed: 7 })).toEqual(first);
    expect(play(2_000, { seed: 8 })).not.toEqual(first);
  });
});
