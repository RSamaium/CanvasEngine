import { describe, expect, test, vi } from "vitest";
import { animatedSignal, Container, h, signal } from "canvasengine";
import { TestBed } from "../../packages/core/testing";

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe("animatedSignal of a child of a frozen container", () => {
  test.each([false, true])("reaches its end after the freeze (set during the freeze: %s)", async (duringFreeze) => {
    const frozen = signal(false);
    const x = animatedSignal(0, { duration: 80 });
    await TestBed.createComponent(() => h(Container, { freeze: frozen }, h(Container, { x })));
    if (duringFreeze) frozen.set(true);
    const done = vi.fn();
    void x.set(100).then(done);
    if (!duringFreeze) {
      await wait(30);
      frozen.set(true);
    }
    await wait(150);
    const during = x();
    expect(during).toBeLessThan(100);
    await wait(50);
    expect(x()).toBe(during);

    frozen.set(false);
    await vi.waitFor(() => expect(x()).toBe(100));
    await vi.waitFor(() => expect(done).toHaveBeenCalledOnce());
  });

  test("stays paused under another frozen element", async () => {
    const outer = signal(false);
    const inner = signal(true);
    const x = animatedSignal(0, { duration: 40 });
    await TestBed.createComponent(() =>
      h(Container, { freeze: outer }, h(Container, { freeze: inner }, h(Container, { x }))));
    outer.set(true);
    void x.set(100);
    await wait(80);

    outer.set(false);
    await wait(80);
    expect(x()).toBeLessThan(100);

    inner.set(false);
    await vi.waitFor(() => expect(x()).toBe(100));
  });
});

describe("animatedSignal paused then resumed", () => {
  test("continues for the time left of its own duration", async () => {
    const x = animatedSignal(0, { duration: 10 });
    const values: number[] = [];
    const done = vi.fn();
    void x.set(100, { duration: 400, onUpdate: (value) => values.push(value) }).then(done);
    await wait(100);
    x.pause();
    const paused = x();
    await wait(50);
    x.resume();
    await wait(60);

    // With the default duration (10 ms) it would already be over
    expect(x()).toBeGreaterThan(paused);
    expect(x()).toBeLessThan(100);
    await vi.waitFor(() => expect(done).toHaveBeenCalledOnce());
    expect(x()).toBe(100);
    // It never goes back
    expect(values).toEqual([...values].sort((a, b) => a - b));
  });
});
