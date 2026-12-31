import { afterEach, describe, expect, test, vi } from "vitest";
import { bootstrapCanvas, Canvas, h, signal, Sprite } from "canvasengine";
import { Texture } from "pixi.js";
import { Weather } from "../../packages/presets/src/Weathers";
import { addGust, ambienceLight, gustAt, toTint } from "../../packages/presets/src/Weathers/atmosphere";

let canvas: any;

afterEach(() => {
  canvas?.directives.tick.stop();
  canvas = undefined;
});

const mountWeather = async (props: any) => {
  const root = document.createElement("div");
  document.body.appendChild(root);
  const weather: any = h(Weather, props);
  ({ canvasElement: canvas } = await bootstrapCanvas(root, () => h(Canvas, { tickStart: true } as any, weather)));
  await vi.waitFor(() => expect(weather.componentInstance.children.length).toBe(2));
  return weather.componentInstance;
};

const layersOf = (weather: any) => weather.children.slice(1);
const lightOf = (weather: any) => weather.children[0];

describe("gusts", () => {
  test("rise and fall smoothly, with calm moments", () => {
    const forces = Array.from({ length: 6000 }, (_, index) => gustAt(index / 60));
    expect(Math.min(...forces)).toBe(0);
    expect(Math.max(...forces)).toBeGreaterThan(0.7);
    expect(Math.max(...forces)).toBeLessThanOrEqual(1);
    const steps = forces.slice(1).map((force, index) => Math.abs(force - forces[index]));
    expect(Math.max(...steps)).toBeLessThan(0.05);
  });

  test("blow to the side of the wind", () => {
    expect(addGust(-0.5, 0.4, 0)).toEqual({ direction: -0.5, strength: 0.4 });
    const left = addGust(-0.5, 0.4, 0.6);
    expect(left.direction * left.strength).toBeCloseTo(-0.8);
    const still = addGust(0, 0.4, 0.6);
    expect(still.direction * still.strength).toBeCloseTo(0.6);
  });

  test("reach the effect, which has a steady wind without them", async () => {
    const gusts = signal(0);
    const weather = await mountWeather({ effect: "rain", windDirection: -1, windStrength: 0.3, gusts });
    await vi.waitFor(() => expect(layersOf(weather)[0]?.children[0].children.length).toBe(4));
    const rain = layersOf(weather)[0].children[0].children[0];
    const wind = () => rain.windInput() * rain.windStrengthInput();
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(wind()).toBeCloseTo(-0.3);

    gusts.set(1);
    // a gust comes in a few seconds at most
    await vi.waitFor(() => expect(wind()).toBeLessThan(-0.35), { timeout: 15000 });
  }, 20000);
});

describe("placement", () => {
  test("covers the canvas and leaves the place of its siblings alone", async () => {
    const root = document.createElement("div");
    document.body.appendChild(root);
    const picture: any = h(Sprite, { texture: Texture.WHITE, width: 300, height: 200 });
    const weather: any = h(Weather, { effect: "snow" });
    ({ canvasElement: canvas } = await bootstrapCanvas(root, () =>
      h(Canvas, { tickStart: true, width: 300, height: 200 } as any, picture, weather)
    ));
    await vi.waitFor(() => expect(weather.componentInstance.children.length).toBe(2));
    // The canvas lays its children out in a row: the weather has no place in it
    expect(picture.componentInstance.layout).toBeTruthy();
    expect(weather.componentInstance.layout).toBeFalsy();
    expect(weather.componentInstance.position).toMatchObject({ x: 0, y: 0 });
  });
});

describe("ambience", () => {
  test("goes from white to the color of the effect", () => {
    expect(toTint(ambienceLight("rain", 0))).toBe(0xffffff);
    expect(toTint(ambienceLight("rain", 1))).toBe(0x6f86b0);
    expect(toTint(ambienceLight("rain", 1, "#f00"))).toBe(0xff0000);
    expect(toTint(ambienceLight("rain", 1, 0x102030))).toBe(0x102030);
    expect(toTint(ambienceLight("rain", 5))).toBe(0x6f86b0);
  });

  test("is not drawn by default, and follows its prop", async () => {
    const ambience = signal(0);
    const weather = await mountWeather({ effect: "rain", ambience });
    expect(lightOf(weather).visible).toBe(false);

    ambience.set(1);
    await vi.waitFor(() => expect(lightOf(weather).visible).toBe(true));
    expect(lightOf(weather).tint).toBe(0x6f86b0);
    expect(lightOf(weather).blendMode).toBe("multiply");
  });
});

describe("transition", () => {
  test("replaces the effect at once by default", async () => {
    const effect = signal("snow");
    const weather = await mountWeather({ effect });
    const [first] = layersOf(weather);
    effect.set("rain");
    await vi.waitFor(() => expect(layersOf(weather)[0]).not.toBe(first));
    expect(layersOf(weather).length).toBe(1);
    expect(layersOf(weather)[0].alpha).toBe(1);
  });

  test("fades the last effect out, with its own props, while the new one fades in", async () => {
    const effect = signal("snow");
    const speed = signal(0.3);
    const weather = await mountWeather({ effect, speed, transition: 400 });
    const [snow] = layersOf(weather);
    expect(snow.alpha).toBe(1);

    speed.set(2);
    effect.set("fog");
    await vi.waitFor(() => expect(layersOf(weather).length).toBe(2));
    const fog = layersOf(weather)[1];
    await vi.waitFor(() => {
      expect(fog.alpha).toBeGreaterThan(0.2);
      expect(fog.alpha).toBeLessThan(0.9);
    }, { interval: 10 });
    expect(snow.alpha + fog.alpha).toBeCloseTo(1);
    expect(snow.children[0].shader.resources.uniforms.uniforms.uSnowSpeed).toBe(0.3);
    expect(fog.children[0].shader.resources.uniforms.uniforms.uSpeed).toBe(2);

    await vi.waitFor(() => expect(layersOf(weather)).toEqual([fog]));
    expect(fog.alpha).toBe(1);
  });
});
