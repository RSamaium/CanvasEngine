import { afterEach, describe, expect, test, vi } from "vitest";
import { bootstrapCanvas, Canvas, Container, h, loop, signal } from "canvasengine";
import { Weather } from "../../packages/presets/src/Weathers";
import { FogOfWar, createFogOfWarController } from "../../packages/presets/src/FogOfWar";

let canvas: any;

afterEach(() => {
  canvas?.directives.tick.stop();
  canvas = undefined;
});

/** Draws `component` in a tracked loop. `give` gives its item again, with the same key and other props. */
const mountTracked = async (component: any, props: any) => {
  const list = signal<any[]>([{ key: "item", props }]);
  const box: any = h(
    Container,
    {},
    loop(list, (item: any) => h(component, item.props), { track: (item: any) => item.key }) as any
  );
  const root = document.createElement("div");
  document.body.appendChild(root);
  ({ canvasElement: canvas } = await bootstrapCanvas(root, () => h(Canvas, { tickStart: true } as any, box)));
  await vi.waitFor(() => expect(box.componentInstance.children.length).toBe(1));
  return {
    instance: box.componentInstance.children[0],
    give: (next: any) => list.set([{ key: "item", props: next }]),
  };
};

/** What `Weather` draws: the mesh of a shader, or the container of the rain or of the particles. */
const drawnBy = (weather: any) => {
  const [, ...layers] = weather.children; // the first child is the light of the scene
  expect(layers.length).toBe(1);
  expect(layers[0].children.length).toBe(1);
  return layers[0].children[0];
};

const uniformsOf = (weather: any) => drawnBy(weather).shader.resources.uniforms.uniforms;

/** The name of the effect on the screen. */
const effectOf = (weather: any) => {
  const drawn = drawnBy(weather);
  if (!drawn.shader) return drawn.children.length === 4 ? "rain" : drawn.children[0].field.effect;
  const uniforms = uniformsOf(weather);
  if ("uSnowSpeed" in uniforms) return "snow";
  if ("uFogOpacity" in uniforms) return "fog";
  return "uCloudAltitude" in uniforms ? "cloud" : "rays";
};

const expectMoving = async (mesh: any) => {
  const time = uniformsOf(mesh).uTime;
  await vi.waitFor(() => expect(uniformsOf(mesh).uTime).toBeGreaterThan(time));
};

describe("Weather in a tracked loop", () => {
  const SHADERS = [
    ["snow", "uSnowSpeed"],
    ["fog", "uSpeed"],
    ["cloud", "uSpeed"],
    ["rays", "uSpeed"],
  ];

  test.each(SHADERS)("%s keeps moving with its shader and takes the new speed", async (effect, uniform) => {
    const { instance, give } = await mountTracked(Weather, { effect, speed: 0.35 });
    await vi.waitFor(() => expect(effectOf(instance)).toBe(effect));
    const mesh = drawnBy(instance);
    const { shader, geometry } = mesh;

    give({ effect, speed: 0.8 });

    expect(drawnBy(instance)).toBe(mesh);
    expect(mesh.shader).toBe(shader);
    expect(mesh.geometry).toBe(geometry);
    await vi.waitFor(() => expect(uniformsOf(instance)[uniform]).toBe(0.8));
    await expectMoving(instance);
  });

  test("follows the signal of the new item, and leaves the old one as it is", async () => {
    const before = signal(0.2);
    const after = signal(0.6);
    const { instance, give } = await mountTracked(Weather, { effect: "fog", speed: before });

    give({ effect: "fog", speed: after });
    await vi.waitFor(() => expect(uniformsOf(instance).uSpeed).toBe(0.6));
    after.set(0.9);
    await vi.waitFor(() => expect(uniformsOf(instance).uSpeed).toBe(0.9));
    expect(before()).toBe(0.2);
  });

  test("takes a prop the first item did not have, and its default once removed", async () => {
    const { instance, give } = await mountTracked(Weather, { effect: "fog" });

    give({ effect: "fog", fogOpacity: 0.6, alpha: 0.5 });
    await vi.waitFor(() => expect(uniformsOf(instance).uFogOpacity).toBe(0.6));
    expect(instance.alpha).toBe(0.5);

    give({ effect: "fog" });
    await vi.waitFor(() => expect(uniformsOf(instance).uFogOpacity).toBe(0.38));
  });

  test("draws the new effect", async () => {
    const { instance, give } = await mountTracked(Weather, { effect: "snow" });

    give({ effect: "fog", speed: 0.7 });
    await vi.waitFor(() => expect(uniformsOf(instance)).toHaveProperty("uFogOpacity"));
    expect(uniformsOf(instance).uSpeed).toBe(0.7);
    await expectMoving(instance);

    give({ effect: "rays" });
    await vi.waitFor(() => expect(uniformsOf(instance)).toHaveProperty("uRayFan"));
    expect(drawnBy(instance).blendMode).toBe("add");

    give({ effect: "snow" });
    await vi.waitFor(() => expect(uniformsOf(instance)).toHaveProperty("uSnowSpeed"));
    expect(drawnBy(instance).blendMode).not.toBe("add");
    await expectMoving(instance);
  });

  test("rain takes the new speed", async () => {
    const { instance, give } = await mountTracked(Weather, { effect: "rain", speed: 0.35 });
    await vi.waitFor(() => expect(effectOf(instance)).toBe("rain"));
    const layer = drawnBy(instance).children[0];
    const read = () => (typeof layer.speedInput === "function" ? layer.speedInput() : layer.speedInput);
    expect(read()).toBe(0.35);

    give({ effect: "rain", speed: 0.8 });
    await vi.waitFor(() => expect(read()).toBe(0.8));
  });
});

describe("Weather replaces its effect", () => {
  const CHANGES = ["snow", "rain", "leaves", "petals", "rays", "embers", "rain", "fog"];

  test("when a tracked item is given again with the same key", async () => {
    const { instance, give } = await mountTracked(Weather, { effect: CHANGES[0] });
    for (const effect of CHANGES) {
      give({ effect });
      await vi.waitFor(() => expect(effectOf(instance)).toBe(effect));
    }
    await expectMoving(instance);
  });

  test("when its signal changes", async () => {
    const effect = signal("leaves");
    const { instance } = await mountTracked(Weather, { effect });
    for (const next of CHANGES) {
      effect.set(next);
      await vi.waitFor(() => expect(effectOf(instance)).toBe(next));
    }
  });

  test("and keeps the last one when the new name is unknown", async () => {
    const effect = signal("rain");
    const { instance } = await mountTracked(Weather, { effect });
    await vi.waitFor(() => expect(effectOf(instance)).toBe("rain"));
    effect.set("sunny");
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(effectOf(instance)).toBe("rain");
  });
});

describe("FogOfWar in a tracked loop", () => {
  test("keeps its picture and its controller, and takes the new props", async () => {
    const controller = createFogOfWarController();
    const props = { mapWidth: 256, mapHeight: 256, controller };
    const { instance, give } = await mountTracked(FogOfWar, {
      ...props,
      visionSources: [{ x: 40, y: 40, radius: 40 }],
    });
    const [mesh] = instance.children;
    const { shader } = mesh;
    await vi.waitFor(() => expect(controller.isVisibleAt(40, 40)).toBe(true));

    give({ ...props, mapWidth: 512, visionSources: [{ x: 200, y: 200, radius: 40 }] });

    expect(instance.children[0]).toBe(mesh);
    expect(mesh.shader).toBe(shader);
    await vi.waitFor(() => expect(controller.isVisibleAt(200, 200)).toBe(true));
    expect(controller.isVisibleAt(40, 40)).toBe(false);
    await vi.waitFor(() => expect(mesh.width).toBe(512));
  });

  test("keeps the places already explored", async () => {
    const controller = createFogOfWarController();
    const props = { mapWidth: 256, mapHeight: 256, controller };
    const { give } = await mountTracked(FogOfWar, { ...props, visionSources: [{ x: 40, y: 40, radius: 40 }] });
    await vi.waitFor(() => expect(controller.isVisibleAt(40, 40)).toBe(true));

    give({ ...props, visionSources: [{ x: 200, y: 200, radius: 40 }] });
    await vi.waitFor(() => expect(controller.isVisibleAt(200, 200)).toBe(true));
    await vi.waitFor(() => expect(controller.stateAt(40, 40)).toBe("explored"));
  });
});
