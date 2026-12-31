import { afterEach, describe, expect, test, vi } from "vitest";
import { library, withLibrary } from "../../packages/core/src/engine/libraries";

describe("libraries loaded when needed", () => {
  test("loads once, then answers at once", async () => {
    const load = vi.fn(async () => "ready");
    const source = library(load);
    expect(source.current).toBeUndefined();
    await Promise.all([source.load(), source.load()]);
    expect(load).toHaveBeenCalledTimes(1);

    const use = vi.fn();
    withLibrary(source, "x", use);
    expect(use).toHaveBeenCalledWith("ready");
  });

  test("tells the tools what is being downloaded", async () => {
    const registry = () => (globalThis as any)[Symbol.for("canvasengine.canvases")];
    let arrive = (_: string) => {};
    const source = library(() => new Promise<string>((resolve) => (arrive = resolve)));
    const failing = library(() => Promise.reject(new Error("offline")));
    const before = registry()?.loading ?? 0;
    const loaded = source.load();
    const failed = failing.load();
    expect(registry().loading).toBe(before + 2);
    await expect(failed).rejects.toThrow("offline");
    expect(registry().loading).toBe(before + 1);
    arrive("ready");
    await loaded;
    expect(registry().loading).toBe(before);
  });

  test("a component destroyed while it loads gets nothing", async () => {
    const source = library(async () => "ready");
    const use = vi.fn();
    withLibrary(source, "x", use)();
    await source.load();
    await Promise.resolve();
    expect(use).not.toHaveBeenCalled();
  });

  test("says what failed, and tries again the next time", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const load = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce("ready");
    const source = library(load);
    const use = vi.fn();
    withLibrary(source, "The sound library", use);
    await vi.waitFor(() => expect(consoleError).toHaveBeenCalledWith(expect.stringContaining("The sound library"), expect.any(Error)));
    withLibrary(source, "The sound library", use);
    await vi.waitFor(() => expect(use).toHaveBeenCalledWith("ready"));
    consoleError.mockRestore();
  });
});

describe("Sound directive", () => {
  const howls: any[] = [];
  afterEach(() => {
    howls.length = 0;
    vi.doUnmock("howler");
    vi.resetModules();
  });

  const mount = async (sound: any) => {
    vi.resetModules();
    vi.doMock("howler", () => ({
      Howl: class {
        constructor(public options: any) {
          howls.push(this);
        }
        on = vi.fn();
        off = vi.fn();
        play = vi.fn();
        pause = vi.fn();
        stop = vi.fn();
        volume = vi.fn();
      },
    }));
    const { Sound } = await import("../../packages/core/src/directives/Sound");
    const directive = new Sound();
    directive.onMount({ props: { sound, context: { tick: () => {} } } } as any);
    return directive;
  };

  test("a change made while the library loads is not lost", async () => {
    const directive = await mount({ src: "a.mp3", volume: 1 });
    expect(howls).toHaveLength(0);
    directive.onUpdate({ volume: 0.2, playing: true });
    await vi.waitFor(() => expect(howls).toHaveLength(1));
    expect(howls[0].options.volume).toBe(0.2);
    expect(howls[0].play).toHaveBeenCalledTimes(1);

    // Loaded now: the next sound does not wait
    const second = new (directive.constructor as any)();
    second.onMount({ props: { sound: { src: "b.mp3" }, context: { tick: () => {} } } });
    expect(howls).toHaveLength(2);
  });

  test("no sound starts after its component is destroyed", async () => {
    const directive = await mount({ src: "a.mp3", autoplay: true });
    directive.onDestroy();
    await vi.dynamicImportSettled();
    expect(howls).toHaveLength(0);
  });
});
