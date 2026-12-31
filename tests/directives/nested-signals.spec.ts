import { afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { Container, h, loop, signal } from "canvasengine";
import { Directive, registerDirective } from "../../packages/core/src/engine/directive";
import { TestBed } from "../../packages/core/testing";
import { howler } from "../../packages/core/src/engine/libraries";

const howls = vi.hoisted(() => [] as any[]);
vi.mock("howler", () => {
  class Howl {
    calls: [string, ...any[]][] = [];
    constructor(public options: any) {
      howls.push(this);
      for (const name of ["play", "pause", "stop", "volume", "loop", "mute", "seek", "rate", "on", "off"]) {
        (this as any)[name] = (...args: any[]) => void this.calls.push([name, ...args]);
      }
    }
  }
  return { Howl, default: { Howl } };
});

const updates: any[][] = [];
class Probe extends Directive {
  onInit() {}
  onMount() {}
  onUpdate(value: any, _element: any, changed?: string) {
    updates.push([JSON.parse(JSON.stringify(value)), changed]);
  }
  onDestroy() {}
}
registerDirective("probe", Probe);

beforeEach(() => {
  howls.length = 0;
  updates.length = 0;
});
afterEach(() => vi.restoreAllMocks());

const mount = (props: any) => TestBed.createComponent(Container, props);
const newCalls = () => howls[0].calls.splice(0);

describe("a signal inside the object of a directive", () => {
  test("gives the whole value and the path of what changed", async () => {
    const a = signal(1), deep = signal(2);
    await mount({ probe: { a, fixed: "f", group: { deep } } });
    expect(updates).toEqual([]);
    a.set(5);
    deep.set(6);
    expect(updates).toEqual([
      [{ a: 5, fixed: "f", group: { deep: 2 } }, "a"],
      [{ a: 5, fixed: "f", group: { deep: 6 } }, "group.deep"],
    ]);
  });

  test("gives no path when the whole value is a signal", async () => {
    const probe = signal({ a: 1 });
    await mount({ probe });
    updates.length = 0;
    probe.set({ a: 2 });
    expect(updates).toEqual([[expect.objectContaining({ value: { a: 2 } }), undefined]]);
  });

  test("does not reach another directive with the name of the property", async () => {
    const probe = signal(1);
    await mount({ probe: { a: 0 }, style: { probe } });
    updates.length = 0;
    probe.set(2);
    expect(updates).toEqual([]);
  });

  test("waits while the element is frozen", async () => {
    const a = signal(1), freeze = signal(false);
    await mount({ probe: { a }, freeze });
    freeze.set(true);
    a.set(2);
    a.set(3);
    expect(updates).toEqual([]);
    freeze.set(false);
    expect(updates).toEqual([[{ a: 3 }, "a"]]);
  });

  test("stops with the element", async () => {
    const a = signal(1);
    const element = await mount({ probe: { a } });
    element.destroy();
    a.set(2);
    expect(updates).toEqual([]);
  });
});

describe("sound", () => {
  // The sound library comes with the first sound
  beforeAll(() => howler.load());

  test("plays and pauses with its signal", async () => {
    const playing = signal(false);
    await mount({ sound: { src: "a.mp3", playing, volume: 0.5 } });
    newCalls();
    playing.set(true);
    expect(newCalls()).toEqual([["play"]]);
    playing.set(false);
    expect(newCalls()).toEqual([["pause"]]);
  });

  test("changes the volume without starting the sound again", async () => {
    const volume = signal(0.2);
    await mount({ sound: { src: "a.mp3", playing: true, seek: 3, volume } });
    newCalls();
    volume.set(0.8);
    expect(newCalls()).toEqual([["volume", 0.8]]);
  });

  test.each([
    ["a signal for the distance", (distance: any) => ({ maxDistance: distance }), 200, 400],
    ["a signal for the whole object", (spatial: any) => spatial, { maxDistance: 200 }, { maxDistance: 400 }],
  ])("follows the distance of a spatial sound: %s", async (_name, spatialOf: any, before: any, after: any) => {
    const value = signal(before);
    const element: any = await mount({
      soundListenerPosition: { x: signal(0), y: signal(0) },
      x: 100,
      sound: { src: "a.mp3", loop: true, spatial: spatialOf(value) },
    });
    const directive = element.directives.sound;
    expect(directive.maxDistance).toBe(200);
    value.set(after);
    expect(directive.maxDistance).toBe(400);
  });

  test("keeps the last values while the sound library is loading", async () => {
    vi.resetModules();
    const { Sound } = await import("../../packages/core/src/directives/Sound");
    const { howler: loading } = await import("../../packages/core/src/engine/libraries");
    const props: any = { context: {}, sound: { src: "a.mp3", playing: false, volume: 0.1 } };
    const sound = new Sound();
    sound.onMount({ props } as any);
    expect(howls).toHaveLength(0);
    for (const [name, value] of [["playing", true], ["volume", 0.7]] as const) {
      props.sound[name] = value;
      sound.onUpdate(props.sound, undefined, name);
    }
    await loading.load();
    await Promise.resolve();
    expect(howls).toHaveLength(1);
    expect(newCalls().filter(([name]) => name !== "on")).toEqual([["volume", 0.7], ["play"]]);
  });

  test("starts once when a tracked item of a loop changes", async () => {
    const items = signal([{ id: 1, volume: 0.1 }]);
    await TestBed.createComponent(Container, {}, loop(items, (item: any) => h(Container, {
      sound: { src: "a.mp3", playing: signal(true), volume: signal(item.volume) },
    }), { track: (item: any) => item.id }));
    await new Promise((resolve) => setTimeout(resolve, 20));
    newCalls();
    items.set([{ id: 1, volume: 0.9 }]);
    await new Promise((resolve) => setTimeout(resolve, 20));
    const calls = newCalls();
    expect(calls).toContainEqual(["volume", 0.9]);
    expect(calls.filter(([name]) => name === "play")).toHaveLength(1);
  });
});
