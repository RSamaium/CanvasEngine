import { afterEach, describe, expect, test, vi } from "vitest";
import { Container, h } from "canvasengine";
import { createNightFilter, DayNightCycle } from "../../packages/presets/src";
import { TestBed } from "../../packages/core/testing";

/** Plays 5 frames of the same game, opened `openedAt` milliseconds after the page, and reads the strength of its flame. */
const playDayNight = async (openedAt: number) => {
  let now = openedAt;
  vi.spyOn(performance, "now").mockImplementation(() => now);
  const lights = [{ x: 10, y: 10, flicker: 1, threshold: 0 }];
  const container: any = await TestBed.createComponent(() => h(Container, null, h(DayNightCycle, { time: 23, lights })));
  const [filter] = container.componentInstance.filters;
  const { tick } = container.props.context;

  return Array.from({ length: 5 }, (_, frame) => {
    now += 100;
    tick.set({ timestamp: now, deltaTime: 100, frame, deltaRatio: 6 });
    return filter.resources.dayNightUniforms.uniforms.uLights[3];
  });
};

const playNight = (openedAt: number, spot: object) => {
  let now = openedAt;
  vi.spyOn(performance, "now").mockImplementation(() => now);
  vi.spyOn(Date, "now").mockImplementation(() => 1_700_000_000_000 + Math.floor(now));
  const filter: any = createNightFilter(undefined, { spots: [{ x: 10, y: 10, ...spot }] });

  return Array.from({ length: 5 }, () => {
    now += 100;
    filter.syncLightToViewport();
    return filter.resources.nightUniforms.uniforms.uSpots[3];
  });
};

describe("a flame is the same each time a game is played again", () => {
  afterEach(() => vi.restoreAllMocks());

  test("in DayNightCycle", async () => {
    const levels = await playDayNight(0);
    // It moves
    expect(new Set(levels).size).toBe(5);
    expect(await playDayNight(1234.5)).toEqual(levels);
  });

  test.each([{ flicker: true }, { pulse: true }])("in NightAmbient, with %o", (spot) => {
    const levels = playNight(0, spot);
    expect(new Set(levels).size).toBe(5);
    playNight(1234.5, spot).forEach((level, index) => expect(level).toBeCloseTo(levels[index], 5));
  });
});
