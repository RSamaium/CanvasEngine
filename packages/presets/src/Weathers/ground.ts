import { h, Mesh, signal, tick } from "canvasengine";
import { Assets, Geometry, Shader, Texture, UniformGroup } from "pixi.js";
import { createSurfaceSampler, type SurfaceClassifier, type SurfaceSample } from "../GroundEffects/surfaceSampler";
import { useReplaceableProps } from "../replaceableProps";
import { createGroundLevels, type GroundLevels, type GroundLevelsOptions } from "./groundLevels";
import { createGroundShader } from "./groundShader";
import { toColorNumber } from "./particles";
import { Root, useVisibleArea } from "./view";

export * from "./groundLevels";

type ReactiveValue<T> = T | (() => T);

export interface GroundMask {
  /** White where the rain and the snow touch the ground, black or transparent elsewhere. */
  texture: Texture;
  x?: number;
  y?: number;
  /** Size in the world. Default: the one of the texture. */
  width?: number;
  height?: number;
}

export interface WeatherGroundProps extends GroundLevelsOptions {
  /** Levels made by `useGroundLevels()`, instead of the ones which follow `effect`. */
  levels?: GroundLevels;
  /** Amount of puddles: `0` for none, `1` by default. */
  puddles?: ReactiveValue<number>;
  /** How much the snow hides the map, from 0 to 1. Default: `0.8` */
  snowOpacity?: ReactiveValue<number>;
  /** Color of the sky in the puddles. */
  skyColor?: ReactiveValue<string | number>;
  /** Where the ground is: an image of the size of the map, or the result of `createGroundMask()`. */
  mask?: ReactiveValue<string | Texture | GroundMask | null | undefined>;
  [prop: string]: any;
}

/**
 * The ground under the weather: the rain makes it wet then draws puddles, the snow covers it little by little, then everything
 * dries and melts. Put it above the map and under the characters.
 *
 * @example
 * <Sprite image="map.png" />
 * <WeatherGround effect={weather} />
 * <Hero />
 * <Weather effect={weather} />
 */
export function WeatherGround(options: WeatherGroundProps) {
  const { levels: given, ...others } = options ?? {};
  const { props, rest } = useReplaceableProps(others, {
    effect: "clear",
    intensity: 1,
    fillTime: 30,
    dryTime: 60,
    maxSnow: 1,
    maxWetness: 1,
    wetness: 0,
    snow: 0,
    puddles: 1,
    snowOpacity: 0.8,
    skyColor: "#a9c3e0",
    mask: undefined,
  });
  const levels = given ?? createGroundLevels({ ...props, wetness: props.wetness(), snow: props.snow() });
  const area = useVisibleArea();

  const uniforms = new UniformGroup({
    uViewSize: { value: [1, 1], type: "vec2<f32>" },
    uViewportOrigin: { value: [0, 0], type: "vec2<f32>" },
    uTime: { value: 0, type: "f32" },
    uWetness: { value: 0, type: "f32" },
    uSnow: { value: 0, type: "f32" },
    uPuddles: { value: 1, type: "f32" },
    uRain: { value: 0, type: "f32" },
    uSnowOpacity: { value: 0.8, type: "f32" },
    uSkyColor: { value: [1, 1, 1], type: "vec3<f32>" },
    uHasMask: { value: 0, type: "f32" },
    uMaskArea: { value: [0, 0, 1, 1], type: "vec4<f32>" },
  });
  const shader = new Shader({
    glProgram: createGroundShader(),
    resources: { uniforms, uMask: Texture.WHITE.source, uMaskSampler: Texture.WHITE.source.style },
  });
  const visible = signal(false);

  let lastMask: unknown;
  const showMask = (mask: GroundMask | null) => {
    const values = uniforms.uniforms as any;
    values.uHasMask = mask ? 1 : 0;
    if (!mask) return;
    const { texture, x = 0, y = 0, width = texture.width, height = texture.height } = mask;
    shader.resources.uMask = texture.source;
    shader.resources.uMaskSampler = texture.source.style;
    values.uMaskArea = [x, y, width, height];
  };
  const updateMask = () => {
    const mask: any = props.mask();
    if (mask === lastMask) return;
    lastMask = mask;
    if (typeof mask === "string") {
      Assets.load(mask).then((texture: Texture) => {
        if (lastMask === mask) showMask({ texture });
      });
    } else if (mask?.source) showMask({ texture: mask });
    else showMask(mask ?? null);
  };

  let time = 0;
  let rain = 0;
  tick(({ deltaTime }) => {
    const seconds = Math.min(deltaTime ?? 16.67, 100) / 1000;
    if (!given) levels.advance(seconds * 1000);
    time += seconds;
    rain += ((props.effect() === "rain" ? 1 : 0) - rain) * Math.min(1, seconds * 1.5);
    area.update();
    updateMask();

    const wetness = levels.wetness();
    const snow = levels.snow();
    const shown = wetness > 0.001 || snow > 0.001;
    if (shown !== visible()) visible.set(shown);
    if (!shown) return;

    const color = toColorNumber(props.skyColor());
    Object.assign(uniforms.uniforms, {
      uViewSize: [area.width(), area.height()],
      uViewportOrigin: [area.x(), area.y()],
      uTime: time,
      uWetness: wetness,
      uSnow: snow,
      uPuddles: Math.max(0, Number(props.puddles()) || 0),
      uRain: rain,
      uSnowOpacity: Math.min(Math.max(Number(props.snowOpacity()) || 0, 0), 1),
      uSkyColor: [((color >> 16) & 255) / 255, ((color >> 8) & 255) / 255, (color & 255) / 255],
    });
  });

  return h(
    Root,
    { ...rest, x: area.x, y: area.y },
    h(Mesh, {
      visible,
      geometry: new Geometry({
        attributes: { aPosition: [0, 0, 1, 0, 1, 1, 0, 1], aUV: [0, 0, 1, 0, 1, 1, 0, 1] },
        indexBuffer: [0, 1, 2, 0, 2, 3],
      }),
      shader,
      width: area.width,
      height: area.height,
    } as any)
  );
}

export interface GroundMaskOptions {
  classify?: SurfaceClassifier;
  /** World pixels for one pixel of the image. Default: `1` */
  scale?: number;
  /** Pixels of the image for one pixel of the mask. Default: `4` */
  step?: number;
  /**
   * How much the weather touches a place, and whether puddles can be there. A number or a boolean is used for both.
   * Default: everything but the water, without puddles on the grass.
   */
  accept?: (sample: SurfaceSample, x: number, y: number) => number | boolean | { cover: number; puddles: number };
}

/**
 * Makes the mask of `WeatherGround` from the image of the map: the water stays as it is.
 * Use `accept` to remove other places, such as the roofs or the inside of a cave.
 */
export async function createGroundMask(
  image: string | HTMLImageElement | HTMLCanvasElement,
  options: GroundMaskOptions = {}
): Promise<GroundMask> {
  const scale = options.scale ?? 1;
  const step = Math.max(1, Math.round(options.step ?? 4));
  const accept =
    options.accept ??
    (({ surface }: SurfaceSample) => ({ cover: surface === "water" ? 0 : 1, puddles: surface === "grass" ? 0 : 1 }));
  const toByte = (value: unknown) => Math.round(Math.min(Math.max(Number(value) || 0, 0), 1) * 255);
  const sampler = await createSurfaceSampler(image, { classify: options.classify, scale, radius: 2 });
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.ceil(sampler.width / scale / step));
  canvas.height = Math.max(1, Math.ceil(sampler.height / scale / step));
  const context = canvas.getContext("2d")!;
  const pixels = context.createImageData(canvas.width, canvas.height);
  for (let row = 0; row < canvas.height; row++) {
    for (let column = 0; column < canvas.width; column++) {
      const x = (column + 0.5) * step * scale;
      const y = (row + 0.5) * step * scale;
      const answer = accept(sampler.sample(x, y), x, y);
      const { cover, puddles } = typeof answer === "object" ? answer : { cover: answer, puddles: answer };
      const index = (row * canvas.width + column) * 4;
      pixels.data[index] = pixels.data[index + 2] = toByte(cover);
      pixels.data[index + 1] = toByte(puddles);
      pixels.data[index + 3] = 255;
    }
  }
  context.putImageData(pixels, 0, 0);
  return {
    texture: Texture.from(canvas),
    width: canvas.width * step * scale,
    height: canvas.height * step * scale,
  };
}
