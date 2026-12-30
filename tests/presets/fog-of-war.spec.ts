import { afterEach, describe, expect, test, vi } from "vitest";
import { bootstrapCanvas, Canvas, Container, h, signal } from "canvasengine";
import { FogOfWar, createFogOfWarController } from "../../packages/presets/src/FogOfWar";
import { createFogOfWarShader } from "../../packages/presets/src/fogOfWarShader";

const canvases: any[] = [];

afterEach(() => {
  canvases.splice(0).forEach((canvas) => canvas.directives.tick.stop());
});

const mountFog = async (props: any) => {
  const root = document.createElement("div");
  document.body.appendChild(root);
  const fog: any = h(FogOfWar, { mapWidth: 320, mapHeight: 256, ...props });
  const { canvasElement } = await bootstrapCanvas(root, () =>
    h(Canvas, { tickStart: true } as any, h(Container, {}, fog))
  );
  canvases.push(canvasElement);
  await vi.waitFor(() => expect(fog.componentInstance.parent).toBeTruthy());
  const [mesh] = fog.componentInstance.children;
  const uniforms = () => mesh.shader.resources.uniforms.uniforms;
  const grid = () => mesh.shader.resources.uGrid;
  /** [seen now, already seen], from 0 to 255, as the shader reads them */
  const drawnAt = (x: number, y: number) => {
    const { resource, width } = grid();
    const cell = uniforms().uCellSize;
    const index = (Math.floor(y / cell) * width + Math.floor(x / cell)) * 4;
    return [resource[index], resource[index + 1]];
  };
  return { instance: fog.componentInstance, mesh, uniforms, grid, drawnAt };
};

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe("FogOfWar", () => {
  test("shows the vision at once, and keeps in memory what was seen", async () => {
    const x = signal(60);
    const { drawnAt } = await mountFog({ fadeTime: 0, visionSources: () => [{ x: x(), y: 60, radius: 40 }] });
    expect(drawnAt(60, 60)).toEqual([255, 255]);
    expect(drawnAt(240, 200)).toEqual([0, 0]);

    x.set(240);
    await vi.waitFor(() => expect(drawnAt(240, 60)).toEqual([255, 255]));
    expect(drawnAt(60, 60)).toEqual([0, 255]);
  });

  test("fades the picture, while the controller does not wait", async () => {
    const controller = createFogOfWarController();
    const x = signal(60);
    const { drawnAt } = await mountFog({
      fadeTime: 1500,
      controller,
      visionSources: () => [{ x: x(), y: 60, radius: 40 }],
    });
    x.set(240);
    await vi.waitFor(() => expect(controller.stateAt(240, 60)).toBe("visible"));
    expect(controller.stateAt(60, 60)).toBe("explored");
    const [seen] = drawnAt(240, 60);
    expect(seen).toBeLessThan(200);
    await vi.waitFor(() => expect(drawnAt(240, 60)).toEqual([255, 255]), { timeout: 4000 });
    await vi.waitFor(() => expect(drawnAt(60, 60)).toEqual([0, 255]), { timeout: 4000 });
  });

  test("draws the same fog as a new one after many moves", async () => {
    const sources = signal<any[]>([]);
    const moved = await mountFog({ fadeTime: 30, visionSources: () => sources() });
    const path = [
      [{ x: 0, y: 0, radius: 50 }],
      [{ x: 300, y: 250, radius: 60 }, { x: 40, y: 200, radius: 30 }],
      [{ x: -500, y: 40, radius: 30 }],
      [{ x: 150, y: 120, radius: 45 }, { x: 170, y: 120, radius: 45, enabled: false }],
    ];
    for (const step of path) {
      sources.set(step);
      await wait(120);
    }
    await wait(200);
    const fresh = await mountFog({ fadeTime: 0, visionSources: path[path.length - 1] });
    const seenNow = (fog: any) => Array.from(fog.grid().resource as Uint8Array).filter((_, i) => i % 4 === 0);
    expect(seenNow(moved)).toEqual(seenNow(fresh));
    expect(moved.drawnAt(300, 250)).toEqual([0, 255]);
  });

  test("sends nothing to the graphics card when nothing changes", async () => {
    const { grid } = await mountFog({ visionSources: [{ x: 60, y: 60, radius: 40 }] });
    await wait(100);
    const update = vi.spyOn(grid(), "update");
    await wait(250);
    expect(update).not.toHaveBeenCalled();
  });

  test("covers a new map size, already explored or not", async () => {
    const mapWidth = signal(320);
    const { mesh, grid, uniforms, drawnAt } = await mountFog({ mapWidth, initialExplored: true });
    expect(drawnAt(300, 200)).toEqual([0, 255]);
    const before = grid();
    mapWidth.set(640);
    await vi.waitFor(() => expect(mesh.width).toBe(640));
    await vi.waitFor(() => expect(grid()).not.toBe(before));
    expect(uniforms().uMapSize).toEqual([640, 256]);
    expect(drawnAt(630, 200)).toEqual([0, 255]);
  });

  test("gives its look to the shader", async () => {
    const clouds = signal(0.5);
    const { uniforms, grid } = await mountFog({
      clouds,
      cloudColor: "#ff0000",
      edgeNoise: 4,
      colors: { unknown: [8, 12, 22, 0.95], explored: [0, 0, 0, 0.5] },
    });
    expect(uniforms().uClouds).toBe(0.5);
    expect(uniforms().uCloudColor).toEqual([1, 0, 0]);
    expect(uniforms().uEdgeNoise).toBe(1);
    expect(uniforms().uUnknown[0]).toBeCloseTo(8 / 255);
    expect(uniforms().uUnknown[3]).toBeCloseTo(0.95, 2);
    expect(grid().scaleMode).toBe("linear");
    clouds.set(0);
    await vi.waitFor(() => expect(uniforms().uClouds).toBe(0));
  });

  test("keeps its cells when it is not smooth", async () => {
    const { uniforms, grid } = await mountFog({ smooth: false });
    expect(uniforms().uSmooth).toBe(0);
    expect(grid().scaleMode).toBe("nearest");
  });

  test("the shader declares all the uniforms it is given", async () => {
    const { uniforms } = await mountFog({});
    const { fragment } = createFogOfWarShader();
    for (const name of Object.keys(uniforms())) expect(fragment).toMatch(new RegExp(`uniform \\w+ ${name};`));
  });
});
