import { afterEach, describe, expect, test, vi } from "vitest";
import { Application } from "pixi.js";
import { adaptWebGPU, createApplication } from "../../packages/core/src/engine/webgpu";

afterEach(() => vi.restoreAllMocks());

describe("createApplication", () => {
  test("uses WebGL when WebGPU cannot start", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const init = vi.spyOn(Application.prototype, "init").mockRejectedValueOnce(new Error("no device")).mockResolvedValueOnce(undefined);
    await createApplication({ preference: "webgpu", width: 50 });
    expect(init.mock.calls.map(([options]) => options?.preference)).toEqual(["webgpu", "webgl"]);
    expect(init.mock.calls[1][0]?.width).toBe(50);
  });

  test("does not hide an error of WebGL", async () => {
    vi.spyOn(Application.prototype, "init").mockRejectedValue(new Error("no context"));
    await expect(createApplication({})).rejects.toThrow("no context");
  });
});

describe("adaptWebGPU", () => {
  const renderer = () => {
    const push = vi.fn();
    const generateCanvas = vi.fn();
    return { push, generateCanvas, filter: { push }, texture: { generateCanvas } as any, gpu: {} as any };
  };

  test("warns once about a filter written for WebGL, and still gives it to Pixi", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const fake = renderer();
    adaptWebGPU(fake);
    const filters = [
      { gpuProgram: {}, glProgram: { fragment: "" } },
      { glProgram: { fragment: "#define SHADER_NAME day-night\nvoid main() {}" } },
    ];
    fake.filter.push({ filterEffect: { filters } });
    fake.filter.push({ filterEffect: { filters } });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain("day-night");
    expect(fake.push).toHaveBeenCalledTimes(2);
  });

  test("leaves to Pixi the textures a canvas cannot hold", () => {
    const fake = renderer();
    adaptWebGPU(fake);
    fake.texture.generateCanvas({ source: { format: "r8unorm" } });
    expect(fake.generateCanvas).toHaveBeenCalledTimes(1);
  });
});
