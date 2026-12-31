import { afterEach, describe, expect, test, vi } from "vitest";
import { bootstrapCanvas, Canvas, Container, h, signal } from "canvasengine";
import {
  TEMPERATE_CYCLE,
  WINTER_CYCLE,
  Weather,
  WeatherCycle,
  WeatherGround,
  WeatherHailField,
  createGroundLevels,
  createWeatherCycle,
  pickNext,
  stepGround,
} from "../../packages/presets/src/Weathers";
import { LightningField, boltPath, flashAt } from "../../packages/presets/src/Weathers/lightning";

let canvas: any;

afterEach(() => {
  canvas?.directives.tick.stop();
  canvas = undefined;
  vi.unstubAllGlobals();
});

const createRandom = (seed = 1) => {
  let state = seed;
  return () => (state = (state * 1664525 + 1013904223) >>> 0) / 4294967296;
};

const mountIn = async (child: any) => {
  const root = document.createElement("div");
  document.body.appendChild(root);
  const scene: any = h(Container, {}, child);
  ({ canvasElement: canvas } = await bootstrapCanvas(root, () => h(Canvas, { tickStart: true } as any, scene)));
  await vi.waitFor(() => expect(child.componentInstance.parent).toBeTruthy());
  return { scene: scene.componentInstance, instance: child.componentInstance };
};
const names = (root: any): string[] => [root.constructor.name, ...(root.children ?? []).flatMap(names)];

describe("lightning", () => {
  const params = { width: 800, height: 600, x: 100, y: 50, flash: 1, color: 0xffffff };

  test("strikes about as often as asked, never more than twice in three seconds", () => {
    const field = new LightningField(createRandom());
    const strikes: any[] = [];
    let time = 0;
    for (let i = 0; i < 60 * 600; i++) {
      time += 1 / 60;
      field.update(1000 / 60, { ...params, rate: 10, onStrike: (strike) => strikes.push({ ...strike, time }) });
    }
    expect(strikes.length).toBeGreaterThan(75);
    expect(strikes.length).toBeLessThan(125);
    for (const { x, y, distance, delay, power } of strikes) {
      expect(x).toBeGreaterThan(100);
      expect(x).toBeLessThan(900);
      expect(y).toBeGreaterThan(50);
      expect(y).toBeLessThan(650);
      expect(delay).toBe(Math.round((distance / 340) * 1000));
      expect(power).toBeGreaterThan(0);
      expect(power).toBeLessThanOrEqual(1);
    }

    const fast = new LightningField(createRandom());
    const times: number[] = [];
    for (let i = 0; i < 60 * 60; i++) fast.update(1000 / 60, { ...params, rate: 1000, onStrike: () => times.push(i / 60) });
    const gaps = times.slice(1).map((value, index) => value - times[index]);
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(1.39);
  });

  test("does nothing at a rate of 0", () => {
    const field = new LightningField(createRandom());
    const onStrike = vi.fn();
    for (let i = 0; i < 3600; i++) field.update(16, { ...params, rate: 0, onStrike });
    expect(onStrike).not.toHaveBeenCalled();
    expect(field.light).toBe(0);
  });

  test("the soft light has a single pulse, much weaker", () => {
    const samples = Array.from({ length: 300 }, (_, i) => flashAt(i / 100, true));
    expect(Math.max(...samples)).toBeLessThanOrEqual(0.35);
    const peak = samples.indexOf(Math.max(...samples));
    expect(samples.slice(1, peak).every((value, i) => value >= samples[i])).toBe(true);
    expect(samples.slice(peak + 1).every((value, i) => value <= samples[peak + i])).toBe(true);
    expect(flashAt(0)).toBe(1);
  });

  test("a bolt goes from the sky to the ground", () => {
    const path = boltPath([10, 0], [60, 400], createRandom());
    expect(path[0]).toEqual([10, 0]);
    expect(path[path.length - 1]).toEqual([60, 400]);
    expect(path.length).toBe(65);
  });

  test("calls the listener given to Weather, and lights up the ambience", async () => {
    const onLightning = vi.fn();
    const { instance } = await mountIn(h(Weather, { effect: "rain", lightning: 600, ambience: 1, onLightning } as any));
    await vi.waitFor(() => expect(onLightning).toHaveBeenCalled(), { timeout: 5000 });
    expect(onLightning.mock.calls[0][0]).toMatchObject({ x: expect.any(Number), power: expect.any(Number) });
    await vi.waitFor(() => expect(instance.children[0].tint).toBeGreaterThan(0x6f86b0), { timeout: 5000 });
    expect(names(instance)).toContain("WeatherLightningLayer");
  });

  test("is not drawn for a weather without it", async () => {
    const { instance } = await mountIn(h(Weather, { effect: "rain" }));
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(names(instance)).not.toContain("WeatherLightningLayer");
  });
});

describe("hail", () => {
  test("falls, bounces, then melts, inside of the view", () => {
    const field = new WeatherHailField(createRandom());
    const params = { width: 1280, height: 720, density: 100, maxDrops: 60 };
    const heights = new Set<string>();
    for (let i = 0; i < 400; i++) {
      field.update(16, params);
      for (const stone of (field as any).stones) {
        expect(stone.height).toBeGreaterThanOrEqual(0);
        if (stone.bounces >= 0 && stone.height > 0) heights.add("bounce");
        if (stone.bounces === 3) heights.add("rest");
      }
    }
    expect(field.particleCount).toBe(60);
    expect([...heights].sort()).toEqual(["bounce", "rest"]);
    field.update(16, { ...params, maxDrops: 5 });
    expect(field.particleCount).toBe(5);
  });
});

describe("new effects of Weather", () => {
  test.each(["clear", "hail", "aurora", "underwater", "heat", "bubbles"])("%s can be shown, then replaced", async (name) => {
    const effect = signal(name);
    const { instance, scene } = await mountIn(h(Weather, { effect }));
    await vi.waitFor(() => expect(instance.children.length).toBe(2));
    const distorted = name === "heat" || name === "underwater";
    await vi.waitFor(() => expect(scene.filters?.length ?? 0).toBe(distorted ? 1 : 0));
    const [, first] = instance.children;
    effect.set("rain");
    await vi.waitFor(() => expect(instance.children[1]).not.toBe(first));
    // The image of the scene is not moved any more
    await vi.waitFor(() => expect(scene.filters?.length ?? 0).toBe(0));
  });

  test("the heat keeps the other filters of the scene", async () => {
    const effect = signal("clear");
    const { scene } = await mountIn(h(Weather, { effect }));
    const { AlphaFilter } = await import("pixi.js");
    const other = new AlphaFilter();
    scene.filters = [other];
    effect.set("heat");
    await vi.waitFor(() => expect(scene.filters.length).toBe(2));
    effect.set("clear");
    await vi.waitFor(() => expect(scene.filters.length).toBe(1));
    expect(scene.filters[0]).toBe(other);
  });

  test("follows a preset given by a signal, under the other props", async () => {
    const preset = signal("lightRain");
    const { instance } = await mountIn(h(Weather, { preset, windDirection: -1, transition: 200 } as any));
    const rainLayers = () => instance.children.slice(1).map((layer: any) => layer.children[0]?.children[0]);
    await vi.waitFor(() => expect(rainLayers()[0]?.speedInput?.()).toBe(0.35));
    preset.set("stormRain");
    // Same effect, but another preset: it fades too
    await vi.waitFor(() => expect(instance.children.length).toBe(3));
    await vi.waitFor(() => expect(instance.children.length).toBe(2), { timeout: 3000 });
    expect(rainLayers()[0].speedInput()).toBe(1.4);
    expect(rainLayers()[0].windInput()).toBe(-1);

    preset.set("notAPreset");
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(rainLayers()[0].speedInput()).toBe(1.4);
  });
});

describe("ground", () => {
  const run = (state: any, seconds: number, options: any) => {
    for (let i = 0; i < seconds * 10; i++) state = stepGround(state, 0.1, options);
    return state;
  };

  test("the rain fills the ground, which dries after it", () => {
    const wet = run({ wetness: 0, snow: 0 }, 15, { effect: "rain", fillTime: 30 });
    expect(wet.wetness).toBeCloseTo(0.5, 1);
    expect(run(wet, 60, { effect: "rain" }).wetness).toBe(1);
    expect(run(wet, 60, { effect: "clear", dryTime: 60 }).wetness).toBe(0);
  });

  test("the snow covers the ground, then leaves water when it melts", () => {
    const white = run({ wetness: 0, snow: 0 }, 40, { effect: "snow", fillTime: 30 });
    expect(white).toEqual({ wetness: 0, snow: 1 });
    const half = run(white, 30, { effect: "clear", dryTime: 60 });
    expect(half.snow).toBeCloseTo(0.5, 1);
    expect(half.wetness).toBeGreaterThan(0.3);
    expect(run(white, 10, { effect: "rain" }).snow).toBeLessThan(run(white, 10, { effect: "clear" }).snow);
    expect(run(white, 200, { effect: "clear" })).toEqual({ wetness: 0, snow: 0 });
  });

  test("hail never covers everything, and does not remove the snow", () => {
    expect(run({ wetness: 0, snow: 0 }, 200, { effect: "hail" }).snow).toBeLessThanOrEqual(0.3);
  });

  test("maxSnow and maxWetness keep the ground under a limit", () => {
    const dry = { wetness: 0, snow: 0 };
    expect(run(dry, 100, { effect: "snow", maxSnow: 0.4 })).toEqual({ wetness: 0, snow: 0.4 });
    // No snow at all: it leaves no water either
    expect(run(dry, 100, { effect: "snow", maxSnow: 0 })).toEqual(dry);
    expect(run(run(dry, 100, { effect: "snow", maxSnow: 0 }), 50, { effect: "clear" })).toEqual(dry);
    // The hail melts while it falls: it stays just under the limit
    const hail = run(dry, 100, { effect: "hail", maxSnow: 0.1 }).snow;
    expect(hail).toBeLessThanOrEqual(0.1);
    expect(hail).toBeGreaterThan(0.09);
    expect(run(dry, 100, { effect: "rain", maxWetness: 0.25 }).wetness).toBe(0.25);
    expect(run(dry, 100, { effect: "rain", maxWetness: 0 })).toEqual(dry);
    // The snow which melts does not go over the limit of the water
    expect(run({ wetness: 0, snow: 1 }, 40, { effect: "clear", maxWetness: 0.2 }).wetness).toBeLessThanOrEqual(0.2);
  });

  test("the ground goes to a lower limit little by little", () => {
    const options = { maxSnow: 0.3, maxWetness: 0.2, dryTime: 60 };
    const snow = stepGround({ wetness: 0, snow: 1 }, 1, { effect: "snow", ...options }).snow;
    expect(snow).toBeLessThan(1);
    expect(snow).toBeGreaterThan(0.95);
    expect(run({ wetness: 0, snow: 1 }, 100, { effect: "snow", ...options }).snow).toBeCloseTo(0.3, 1);
    const { wetness } = stepGround({ wetness: 1, snow: 0 }, 1, { effect: "rain", ...options });
    expect(wetness).toBeLessThan(1);
    expect(wetness).toBeGreaterThan(0.95);
    expect(run({ wetness: 1, snow: 0 }, 100, { effect: "rain", ...options }).wetness).toBeCloseTo(0.2, 5);
  });

  test("WeatherGround stays dry and without snow with limits of 0", async () => {
    const { instance } = await mountIn(h(WeatherGround, { effect: "snow", fillTime: 0.1, maxSnow: 0 }));
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(instance.children[0].visible).toBe(false);
  });

  test("createGroundLevels reads its options at each step", () => {
    const effect = signal("rain");
    const levels = createGroundLevels({ effect, fillTime: () => 10, snow: 0.2 });
    levels.advance(5000);
    expect(levels.wetness()).toBeGreaterThan(0.4);
    effect.set("snow");
    const before = levels.snow();
    levels.advance(2000);
    expect(levels.snow()).toBeGreaterThan(before);
  });

  test("WeatherGround is drawn only when there is something on the ground", async () => {
    const levels = createGroundLevels();
    const { instance } = await mountIn(h(WeatherGround, { levels }));
    const [mesh] = instance.children;
    expect(mesh.visible).toBe(false);
    levels.snow.set(0.4);
    await vi.waitFor(() => expect(mesh.visible).toBe(true));
    await vi.waitFor(() => expect(mesh.shader.resources.uniforms.uniforms.uSnow).toBe(0.4));
  });

  test("WeatherGround follows the weather by itself", async () => {
    const { instance } = await mountIn(h(WeatherGround, { effect: "rain", fillTime: 0.5 }));
    const uniforms = () => instance.children[0].shader.resources.uniforms.uniforms;
    await vi.waitFor(() => expect(uniforms().uWetness).toBe(1), { timeout: 4000 });
  });
});

describe("weather cycle", () => {
  test("goes from one state to another after its time", () => {
    const onChange = vi.fn();
    const cycle = createWeatherCycle({
      states: { clear: { duration: 10, next: "rain" }, rain: { weather: "steadyRain", duration: 5, next: "clear" } },
      onChange,
    });
    expect([cycle.state(), cycle.effect(), cycle.next()]).toEqual(["clear", "clear", "rain"]);
    cycle.advance(9900);
    expect(cycle.state()).toBe("clear");
    cycle.advance(200);
    expect([cycle.state(), cycle.effect(), cycle.weather(), cycle.next()]).toEqual(["rain", "rain", "steadyRain", "clear"]);
    expect(onChange).toHaveBeenCalledWith("rain", "clear");

    cycle.pause();
    cycle.advance(60000);
    expect(cycle.state()).toBe("rain");
    cycle.resume();
    cycle.setSpeed(10);
    cycle.advance(600);
    expect(cycle.state()).toBe("clear");
  });

  test("follows the chances of each state", () => {
    const states = { a: { next: { b: 3, c: 1, d: 0 } }, b: {}, c: {}, d: {} };
    const random = createRandom(3);
    const counts: Record<string, number> = { b: 0, c: 0, d: 0 };
    for (let i = 0; i < 4000; i++) counts[pickNext("a", states, random)]++;
    expect(counts.b / 4000).toBeCloseTo(0.75, 1);
    expect(counts.d).toBe(0);
    expect(["a", "c", "d"]).toContain(pickNext("b", states, random));
  });

  test("tells the mistakes at the start", () => {
    expect(() => createWeatherCycle({ states: { a: { next: "nowhere" } } })).toThrow(/nowhere, after a/);
    expect(() => createWeatherCycle({ states: { a: { weather: "nothing" } } })).toThrow(/nothing/);
    expect(() => createWeatherCycle({ start: "nowhere" })).toThrow(/nowhere/);
  });

  test.each([["temperate", TEMPERATE_CYCLE], ["winter", WINTER_CYCLE]])("the %s cycle reaches all its states", (_name, states) => {
    const seen = new Set<string>();
    const cycle = createWeatherCycle({ states, random: createRandom(5) });
    for (let i = 0; i < 20000; i++) {
      cycle.advance(1000);
      seen.add(cycle.state());
    }
    expect([...seen].sort()).toEqual(Object.keys(states).sort());
  });

  test("WeatherCycle draws the state, and fades to the next one", async () => {
    const cycle = createWeatherCycle({ states: { clear: {}, rain: { weather: "steadyRain" } } });
    const { instance } = await mountIn(h(WeatherCycle, { cycle, transition: 150 }));
    expect(names(instance)).not.toContain("RainTextureLayer");
    cycle.setState("rain");
    await vi.waitFor(() => expect(names(instance).filter((name) => name === "RainTextureLayer").length).toBe(3));
    await vi.waitFor(() => expect(instance.children[1].alpha).toBe(1), { timeout: 3000 });
  });
});
