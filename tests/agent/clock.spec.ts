import { beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { Clock } from "../../packages/agent/src/driver/clock";

const clock = new Clock();
beforeAll(() => clock.install());
beforeEach(() => clock.pause());

const play = async (frames: number) => {
  for (let index = 0; index < frames; index++) await clock.step();
};

describe("Clock", () => {
  test("nothing moves while it is paused", async () => {
    const callback = vi.fn();
    setTimeout(callback, 1);
    requestAnimationFrame(callback);
    const { now, date } = { now: performance.now(), date: Date.now() };

    await clock.sleep(40);

    expect(callback).not.toHaveBeenCalled();
    expect(performance.now()).toBe(now);
    expect(Date.now()).toBe(date);
    expect(new Date().getTime()).toBe(date);
  });

  test("a second is sixty frames, for every timer", async () => {
    const date = Date.now();
    const interval = vi.fn();
    const timeout = vi.fn();
    const id = setInterval(interval, 100);
    setTimeout(timeout, 990, "value");
    const deltas: number[] = [];
    let last = performance.now();
    const loop = (timestamp: number) => {
      deltas.push(timestamp - last);
      last = timestamp;
      if (deltas.length < 60) requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);

    await play(60);
    clearInterval(id);

    expect(Date.now() - date).toBeGreaterThanOrEqual(999);
    expect(Date.now() - date).toBeLessThanOrEqual(1001);
    expect(interval.mock.calls.length).toBeGreaterThanOrEqual(9);
    expect(timeout).toHaveBeenCalledExactlyOnceWith("value");
    expect(deltas).toHaveLength(60);
    deltas.forEach((delta) => expect(delta).toBeCloseTo(1000 / 60, 6));
  });

  test("timers run in the order of their time, each at its own time", async () => {
    const start = performance.now();
    const order: Array<[string, number]> = [];
    setTimeout(() => order.push(["late", performance.now() - start]), 10);
    setTimeout(() => order.push(["early", performance.now() - start]), 5);
    await play(1);
    expect(order.map(([name]) => name)).toEqual(["early", "late"]);
    expect(order[0][1]).toBeCloseTo(5, 6);
  });

  test("Date keeps its other uses", () => {
    const now = Date.now();
    expect(Date()).toBe(new Date(now).toString());
    expect(new Date(2020, 1, 3).getMonth()).toBe(1);
    expect(Date.UTC(1970, 0, 2)).toBe(86_400_000);
    expect(new Date().constructor).toBe(Date);
    class Day extends Date {}
    expect(new Day()).toBeInstanceOf(Day);
    expect(new Day().getTime()).toBe(now);
    // A date the page did not make itself
    expect(structuredClone(new Date())).toBeInstanceOf(Date);
  });

  test("cancelled timers and frames do not run", async () => {
    const callback = vi.fn();
    clearTimeout(setTimeout(callback, 1));
    cancelAnimationFrame(requestAnimationFrame(callback));
    const second = { id: 0 };
    requestAnimationFrame(() => cancelAnimationFrame(second.id));
    second.id = requestAnimationFrame(callback);
    await play(2);
    expect(callback).not.toHaveBeenCalled();
  });

  test("a timer without delay that restarts itself does not block a frame", async () => {
    let count = 0;
    let stop = false;
    const again = () => {
      count++;
      if (!stop) setTimeout(again, 0);
    };
    setTimeout(again, 0);
    await play(1);
    stop = true;
    await play(1);
    expect(count).toBeGreaterThan(1);
  });

  test("real time comes back after resume, without a jump", async () => {
    const callback = vi.fn();
    const before = performance.now();
    setTimeout(callback, 20);
    clock.resume();
    expect(performance.now() - before).toBeLessThan(15);
    await clock.sleep(60);
    expect(callback).toHaveBeenCalledOnce();
    expect(performance.now()).toBeGreaterThan(before + 40);
  });
});
