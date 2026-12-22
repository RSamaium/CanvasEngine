import { Scheduler, signal } from "canvasengine";
import { expect, test } from "vitest";

test.each([30, 60, 75, 90, 120, 144, 165, 240])("deltaRatio adds up to real time at %i Hz", (hz) => {
  const tick = signal<any>({});
  const scheduler = new Scheduler();
  (scheduler as any).tick = tick;

  scheduler.nextTick(1000);
  let ticks = 0;
  for (let i = 1; i <= hz; i++) {
    scheduler.nextTick(1000 + (i * 1000) / hz);
    ticks += tick().deltaRatio;
  }

  // One second is 60 ticks of 1/60s
  expect(ticks).toBeCloseTo(60, 5);
});
