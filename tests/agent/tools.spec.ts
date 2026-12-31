import { afterEach, describe, expect, test, vi } from "vitest";
import { registerWebMcp } from "../../packages/agent/src/webmcp";
import { tools } from "../../packages/agent/src/tools";
import { validate } from "../../packages/agent/src/schema";
import { resolveButton } from "../../packages/agent/src/driver/gamepad";
import { resolveKey } from "../../packages/agent/src/driver/keys";
import { toPlain } from "../../packages/agent/src/driver/values";
import { signal } from "canvasengine";

const fakeDriver = (overrides = {}): any => ({
  step: vi.fn(async () => ({ frame: 1, changed: [] })),
  press: vi.fn(async () => ({ frame: 1, changed: [] })),
  problems: () => [],
  takeNewErrors: () => [],
  ...overrides,
});

describe("tools", () => {
  test("a wrong call is refused with what to write instead", async () => {
    const driver = fakeDriver();
    await expect(tools.step.execute(driver, { frame: 3 })).rejects.toThrow("arguments.frame does not exist. Known: frames");
    await expect(tools.step.execute(driver, { frames: 1.5 })).rejects.toThrow("whole number");
    await expect(tools.act.execute(driver, { action: "jump" })).rejects.toThrow("must be one of press");
    await expect(tools.act.execute(driver, { action: "press" })).rejects.toThrow("press needs key");
    await expect(tools.act.execute(driver, { action: "click", x: 3 })).rejects.toThrow("click needs target, or both x and y");
    expect(driver.step).not.toHaveBeenCalled();
  });

  test("act gives the driver only what was asked", async () => {
    const answer = async () => ({ frame: 1, changed: [] });
    const driver = fakeDriver({ click: vi.fn(answer), touchMove: vi.fn(answer), stick: vi.fn(answer), pinch: vi.fn(answer) });
    await tools.act.execute(driver, { action: "click", target: "#hero" });
    expect(driver.click).toHaveBeenCalledWith("#hero", {});
    await tools.act.execute(driver, { action: "click", x: 1, y: 2, button: "right", frames: 5 });
    expect(driver.click).toHaveBeenLastCalledWith({ x: 1, y: 2 }, { button: "right", frames: 5 });
    await tools.act.execute(driver, { action: "touch_move", toX: 1, toY: 2, finger: 2 });
    expect(driver.touchMove).toHaveBeenCalledWith({ x: 1, y: 2 }, { finger: 2 });
    await tools.act.execute(driver, { action: "stick", x: 0, y: -1, side: "right" });
    expect(driver.stick).toHaveBeenCalledWith({ x: 0, y: -1 }, { side: "right" });
    await expect(tools.act.execute(driver, { action: "stick", x: 1 })).rejects.toThrow("stick needs y");
    await expect(tools.act.execute(driver, { action: "pinch", target: "#map" })).rejects.toThrow("pinch needs scale");
    await expect(tools.act.execute(driver, { action: "click", target: "#hero", button: "middle" })).rejects.toThrow("must be one of left, right");
  });

  test("step waits for a condition when there is one", async () => {
    const driver = fakeDriver({ stepUntil: vi.fn(async () => ({ frame: 9, changed: [], reached: true, played: 9 })) });
    expect(await tools.step.execute(driver, { until: "#boss gone" })).toMatchObject({ reached: true, played: 9 });
    expect(driver.stepUntil).toHaveBeenCalledWith("#boss gone", {});
    await tools.step.execute(driver, { until: "#boss gone", frames: 30 });
    expect(driver.stepUntil).toHaveBeenLastCalledWith("#boss gone", { frames: 30 });
    expect(driver.step).not.toHaveBeenCalled();
  });

  test("an answer carries the new errors and the impossible values", async () => {
    const errors = [{ level: "error", message: "Boom", count: 1 }];
    const driver = fakeDriver({ takeNewErrors: () => errors, problems: () => ["#hero: INVALID x=NaN"] });
    expect(await tools.step.execute(driver, { frames: 5 })).toEqual({
      frame: 1, changed: [], problems: ["#hero: INVALID x=NaN"], errors,
    });
  });

  test("inherited names are not arguments", () => {
    expect(validate({ type: "object", properties: {} }, JSON.parse('{"constructor": 1}'))).toContain("does not exist");
  });
});

describe("keys", () => {
  test("accepts the names of the controls and of the browser", () => {
    expect(resolveKey("up").keyCode).toBe(38);
    expect(resolveKey("ArrowUp").keyCode).toBe(38);
    expect(resolveKey(" ").key).toBe(" ");
    expect(resolveKey("A").code).toBe("KeyA");
    expect(resolveKey("Digit1").keyCode).toBe(49);
    expect(resolveKey("Escape").keyCode).toBe(27);
    expect(resolveKey("page up").keyCode).toBe(33);
    expect(() => resolveKey("jump")).toThrow("Unknown key");
  });
});

describe("buttons of the gamepad", () => {
  test("accepts the names of the buttons and those of the controls", () => {
    expect(resolveButton("gamepad_a")).toBe(0);
    expect(resolveButton("button_9")).toBe(resolveButton("gamepad_start"));
    expect(resolveButton("Gamepad_Right")).toBe(15);
    // Those are keys
    expect(resolveButton("a")).toBeNull();
    expect(resolveButton("right")).toBeNull();
    expect(() => resolveButton("gamepad_z")).toThrow("Use gamepad_a");
    expect(() => resolveButton("button_17")).toThrow("button_0 to button_16");
  });
});

describe("toPlain", () => {
  test("reads signals and names what is not JSON", () => {
    const loop: any = { score: signal(3), wrong: NaN, run() {}, map: new Map() };
    loop.self = loop;
    expect(toPlain(loop)).toEqual({ score: 3, wrong: "NaN", run: "[Function run]", map: "[Map]", self: "[Circular]" });
  });
});

describe("registerWebMcp", () => {
  afterEach(() => { delete (document as any).modelContext; });

  test("does nothing without WebMCP", async () => {
    expect((await registerWebMcp({ driver: fakeDriver() })).supported).toBe(false);
  });

  test("registers every tool, and removes them", async () => {
    const registered = new Map<string, any>();
    (document as any).modelContext = {
      async registerTool(tool: any, { signal }: any) {
        registered.set(tool.name, tool);
        signal.addEventListener("abort", () => registered.delete(tool.name));
      },
    };
    const driver = fakeDriver();
    const { supported, unregister } = await registerWebMcp({ driver });

    expect(supported).toBe(true);
    expect([...registered.keys()]).toEqual(Object.keys(tools).map((name) => `canvasengine_${name}`));
    await registered.get("canvasengine_step").execute({ frames: 4 });
    expect(driver.step).toHaveBeenCalledWith(4);
    unregister();
    expect(registered.size).toBe(0);
  });
});
