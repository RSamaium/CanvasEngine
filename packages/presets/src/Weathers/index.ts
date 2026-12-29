import {
  Container,
  createComponent,
  DisplayObject,
  tick,
  h,
  Mesh,
  registerComponent,
  signal,
  computed,
  loop,
  mount,
  effect as watchEffect,
} from "canvasengine";
import {
  Container as PixiContainer,
  Geometry,
  Graphics as PixiGraphics,
  Shader,
  TilingSprite as PixiTilingSprite,
  Texture,
  UniformGroup,
} from "pixi.js";
import { useReplaceableProps } from "../replaceableProps";
import { createSnowShader } from "./snow";
import { createFogShader, createCloudShader } from "./fog";
import { createRaysShader } from "./rays";
import {
  WEATHER_PARTICLE_EFFECTS,
  WeatherParticleField,
  isWeatherParticleEffect,
  type WeatherParticleEffect,
} from "./particles";

export { WEATHER_PARTICLE_EFFECTS, WeatherParticleField };
export type { WeatherParticleEffect };

/** The effects drawn by a shader on a mesh */
const SHADER_EFFECTS = new Set(["snow", "fog", "cloud", "rays"]);

const rainTextures = new Map<number, Texture>();

const resolveValue = (value: any) => (typeof value === "function" ? value() : value);

type RainSplash = {
  x: number;
  y: number;
  age: number;
  life: number;
  radius: number;
  delay: number;
};

function seededRandom(seed: number) {
  let value = seed * 9301 + 49297;
  return () => {
    value = (value * 9301 + 49297) % 233280;
    return value / 233280;
  };
}

function createRainTexture(seed = 1): Texture {
  if (rainTextures.has(seed)) return rainTextures.get(seed)!;
  if (typeof document === "undefined") return Texture.WHITE;

  const random = seededRandom(seed);
  const canvas = document.createElement("canvas");
  canvas.width = 192;
  canvas.height = 192;
  const context = canvas.getContext("2d");
  if (!context) return Texture.WHITE;

  context.clearRect(0, 0, canvas.width, canvas.height);
  context.lineCap = "round";

  for (let i = 0; i < 62; i++) {
    const x = random() * canvas.width;
    const y = random() * canvas.height;
    const length = 18 + random() * 24;
    const slant = 4 + random() * 8;
    const alpha = 0.2 + random() * 0.22;
    const lineWidth = random() > 0.76 ? 1.9 : 1.15;
    const gradient = context.createLinearGradient(x, y, x + slant, y + length);

    gradient.addColorStop(0, "rgba(220,235,255,0)");
    gradient.addColorStop(0.28, `rgba(220,235,255,${alpha})`);
    gradient.addColorStop(0.72, `rgba(235,245,255,${alpha * 0.86})`);
    gradient.addColorStop(1, "rgba(220,235,255,0)");

    context.strokeStyle = gradient;
    context.lineWidth = lineWidth;
    context.beginPath();
    context.moveTo(x, y);
    context.lineTo(x + slant, y + length);
    context.stroke();
  }

  const texture = Texture.from(canvas);
  rainTextures.set(seed, texture);
  return texture;
}

/**
 * Owns the tick subscription of a weather layer across async mounts.
 *
 * `onDestroy` can run while `onMount` is suspended on `super.onMount()`, and
 * mounts can overlap. Each mount gets a generation: a mount resumed after a
 * destroy or a newer mount no longer subscribes, and a new subscription
 * always replaces the previous one.
 *
 * @example
 * const generation = this.tickLifecycle.begin();
 * await super.onMount(element, index);
 * if (!this.tickLifecycle.isCurrent(generation)) return;
 * this.tickLifecycle.subscribe(observable.subscribe(onTick));
 */
class TickLifecycle {
  private generation = 0;
  private subscription: any;

  begin() {
    return ++this.generation;
  }

  isCurrent(generation: number) {
    return generation === this.generation;
  }

  subscribe(subscription: any) {
    this.subscription?.unsubscribe?.();
    this.subscription = subscription;
  }

  end() {
    this.generation++;
    this.subscription?.unsubscribe?.();
    this.subscription = undefined;
  }
}

class RainTextureLayer extends DisplayObject(PixiTilingSprite) {
  private tickLifecycle = new TickLifecycle();
  private widthInput = 1000;
  private heightInput = 1000;
  private speedInput = 1;
  private windInput = 0;
  private windStrengthInput = 0;
  private fallScaleInput = 1;
  private densityInput = 120;
  private maxDropsInput = 80;
  private topDownInput = true;
  private topDownTileScale = { x: 1, y: 1 };
  private sideTileScale = { x: 1, y: 1 };
  private topDownAlpha = 0.5;
  private sideAlpha = 0.4;
  private offsetX = 0;
  private offsetY = 0;

  onUpdate(props: any) {
    super.onUpdate(props);
    if (props.texture) this.texture = props.texture;
    if (props.topDownTileScale) this.topDownTileScale = props.topDownTileScale;
    if (props.sideTileScale) this.sideTileScale = props.sideTileScale;
    if (props.topDownAlpha !== undefined) this.topDownAlpha = props.topDownAlpha;
    if (props.sideAlpha !== undefined) this.sideAlpha = props.sideAlpha;
    if (props.startX !== undefined) this.offsetX = props.startX;
    if (props.startY !== undefined) this.offsetY = props.startY;
    if (props.speed !== undefined) this.speedInput = props.speed;
    if (props.windDirection !== undefined) this.windInput = props.windDirection;
    if (props.windStrength !== undefined) this.windStrengthInput = props.windStrength;
    if (props.fallScale !== undefined) this.fallScaleInput = props.fallScale;
    if (props.density !== undefined) this.densityInput = props.density;
    if (props.maxDrops !== undefined) this.maxDropsInput = props.maxDrops;
    if (props.topDown !== undefined) this.topDownInput = props.topDown;
    if (props.width !== undefined) {
      this.widthInput = props.width;
      this.width = Number(resolveValue(props.width)) || this.width;
    }
    if (props.height !== undefined) {
      this.heightInput = props.height;
      this.height = Number(resolveValue(props.height)) || this.height;
    }
  }

  async onMount(element: any, index?: number) {
    const generation = this.tickLifecycle.begin();
    await super.onMount(element, index);
    if (this.destroyed || !this.tickLifecycle.isCurrent(generation)) return;
    this.widthInput = element.propObservables?.width ?? element.props.width ?? this.widthInput;
    this.heightInput = element.propObservables?.height ?? element.props.height ?? this.heightInput;
    this.speedInput = element.propObservables?.speed ?? element.props.speed ?? this.speedInput;
    this.windInput = element.propObservables?.windDirection ?? element.props.windDirection ?? this.windInput;
    this.windStrengthInput = element.propObservables?.windStrength ?? element.props.windStrength ?? this.windStrengthInput;
    this.densityInput = element.propObservables?.density ?? element.props.density ?? this.densityInput;
    this.maxDropsInput = element.propObservables?.maxDrops ?? element.props.maxDrops ?? this.maxDropsInput;
    this.topDownInput = element.propObservables?.topDown ?? element.props.topDown ?? this.topDownInput;
    this.tickLifecycle.subscribe(element.props.context?.tick?.observable?.subscribe(({ value }: any) => {
      const delta = Math.min(value?.deltaTime ?? 16.67, 50) / 16.67;
      const speed = Number(resolveValue(this.speedInput)) || 0;
      const windDirection = Number(resolveValue(this.windInput)) || 0;
      const windStrength = Number(resolveValue(this.windStrengthInput)) || 0;
      const fallScale = Number(resolveValue(this.fallScaleInput)) || 1;
      const density = Number(resolveValue(this.densityInput)) || 120;
      const maxDrops = Number(resolveValue(this.maxDropsInput)) || 80;
      const topDown = resolveValue(this.topDownInput) !== false && resolveValue(this.topDownInput) !== 0;
      const width = Number(resolveValue(this.widthInput)) || this.width;
      const height = Number(resolveValue(this.heightInput)) || this.height;
      const dropFactor = Math.min(Math.max(maxDrops / 100, 0.45), 1.65);
      const intensity = Math.min(Math.max((density / 180) * dropFactor, 0.35), 1.55);
      const tileScale = topDown ? this.topDownTileScale : this.sideTileScale;
      const fall = (7.2 + speed * 4.8) * fallScale * delta;
      const drift = windDirection * windStrength * 3.8 * delta;

      this.width = width;
      this.height = height;
      this.alpha = (topDown ? this.topDownAlpha : this.sideAlpha) * intensity;
      this.tileScale.set(tileScale.x, tileScale.y);
      this.offsetX += drift + fall * 0.12;
      this.offsetY += fall;
      this.tilePosition.set(this.offsetX, this.offsetY);
    }));
  }

  async onDestroy(parent: any, afterDestroy: any) {
    this.tickLifecycle.end();
    await super.onDestroy(parent, afterDestroy);
  }
}

registerComponent("RainTextureLayer", RainTextureLayer);

const RainLayer = (props: any) => createComponent("RainTextureLayer", props);

class RainImpactLayer extends DisplayObject(PixiContainer) {
  private tickLifecycle = new TickLifecycle();
  private graphics = new PixiGraphics();
  private widthInput = 1000;
  private heightInput = 1000;
  private speedInput = 1;
  private densityInput = 120;
  private maxDropsInput = 80;
  private topDownInput = true;
  private windInput = 0;
  private windStrengthInput = 0;
  private lastTopDown: boolean | null = null;
  private splashes: RainSplash[] = [];

  onUpdate(props: any) {
    super.onUpdate(props);
    if (props.width !== undefined) {
      this.widthInput = props.width;
      this.width = Number(resolveValue(props.width)) || this.width;
    }
    if (props.height !== undefined) {
      this.heightInput = props.height;
      this.height = Number(resolveValue(props.height)) || this.height;
    }
    if (props.speed !== undefined) this.speedInput = props.speed;
    if (props.density !== undefined) this.densityInput = props.density;
    if (props.maxDrops !== undefined) this.maxDropsInput = props.maxDrops;
    if (props.topDown !== undefined) this.topDownInput = props.topDown;
    if (props.windDirection !== undefined) this.windInput = props.windDirection;
    if (props.windStrength !== undefined) this.windStrengthInput = props.windStrength;
  }

  async onMount(element: any, index?: number) {
    const generation = this.tickLifecycle.begin();
    await super.onMount(element, index);
    if (this.destroyed || !this.tickLifecycle.isCurrent(generation)) return;
    this.addChild(this.graphics);
    this.widthInput = element.propObservables?.width ?? element.props.width ?? this.widthInput;
    this.heightInput = element.propObservables?.height ?? element.props.height ?? this.heightInput;
    this.speedInput = element.propObservables?.speed ?? element.props.speed ?? this.speedInput;
    this.densityInput = element.propObservables?.density ?? element.props.density ?? this.densityInput;
    this.maxDropsInput = element.propObservables?.maxDrops ?? element.props.maxDrops ?? this.maxDropsInput;
    this.topDownInput = element.propObservables?.topDown ?? element.props.topDown ?? this.topDownInput;
    this.windInput = element.propObservables?.windDirection ?? element.props.windDirection ?? this.windInput;
    this.windStrengthInput = element.propObservables?.windStrength ?? element.props.windStrength ?? this.windStrengthInput;

    this.tickLifecycle.subscribe(element.props.context?.tick?.observable?.subscribe(({ value }: any) => {
      const delta = Math.min(value?.deltaTime ?? 16.67, 50) / 16.67;
      this.drawImpacts(delta);
    }));
  }

  private numberValue(input: any, fallback: number) {
    const value = Number(resolveValue(input));
    return Number.isFinite(value) && value > 0 ? value : fallback;
  }

  private booleanValue(input: any) {
    const value = resolveValue(input);
    return value !== false && value !== 0;
  }

  private resetSplash(splash: RainSplash, width: number, height: number, topDown: boolean, warm = false) {
    splash.x = Math.random() * width;
    splash.y = topDown
      ? height * (0.12 + Math.random() * 0.78)
      : height * (0.78 + Math.random() * 0.12);
    splash.life = 0.24 + Math.random() * 0.22;
    splash.radius = topDown ? 2.2 + Math.random() * 3.2 : 3.4 + Math.random() * 4.4;
    splash.delay = 0.12 + Math.random() * 0.55;
    splash.age = warm ? Math.random() * splash.life : -Math.random() * splash.delay;
  }

  private ensureSplashCount(count: number, width: number, height: number, topDown: boolean) {
    while (this.splashes.length < count) {
      const splash = { x: 0, y: 0, age: 0, life: 0.35, radius: 3, delay: 0.25 };
      this.resetSplash(splash, width, height, topDown, true);
      this.splashes.push(splash);
    }
    if (this.splashes.length > count) {
      this.splashes.length = count;
    }
  }

  private drawImpacts(delta: number) {
    const width = this.numberValue(this.widthInput, 1000);
    const height = this.numberValue(this.heightInput, 1000);
    const speed = this.numberValue(this.speedInput, 1);
    const density = this.numberValue(this.densityInput, 120);
    const maxDrops = this.numberValue(this.maxDropsInput, 80);
    const topDown = this.booleanValue(this.topDownInput);
    const windDirection = Number(resolveValue(this.windInput)) || 0;
    const windStrength = Number(resolveValue(this.windStrengthInput)) || 0;
    const intensity = Math.min(Math.max(density / 180, 0.45), 1.55);
    const count = Math.min(Math.round(maxDrops), Math.round((topDown ? 54 : 34) * intensity));
    const g = this.graphics;

    if (this.lastTopDown !== topDown) {
      this.splashes.length = 0;
      this.lastTopDown = topDown;
    }

    this.alpha = topDown ? 0.9 : 0.82;
    this.ensureSplashCount(count, width, height, topDown);
    g.clear();

    for (const splash of this.splashes) {
      splash.age += (0.045 + speed * 0.018) * delta;
      if (splash.age > splash.life) {
        this.resetSplash(splash, width, height, topDown);
        continue;
      }
      if (splash.age < 0) continue;

      const phase = splash.age / splash.life;
      const fade = Math.pow(1 - phase, 1.7) * intensity;
      const spread = splash.radius * (0.65 + phase * 2.6);
      const yLift = topDown ? phase * 0.8 : phase * 1.6;
      const drift = windDirection * windStrength * 7 * phase;
      const x = splash.x + drift;
      const y = splash.y - yLift;
      const alpha = Math.min(0.62, 0.44 * fade);

      g.ellipse(x, y, spread, splash.radius * (0.18 + phase * 0.16))
        .stroke({ color: 0xcfe9ff, alpha, width: topDown ? 1.15 : 1.35 });

      g.moveTo(x - spread * 1.15, y - 0.4)
        .lineTo(x - spread * 0.35, y - splash.radius * 0.24)
        .stroke({ color: 0xe5f6ff, alpha: alpha * 0.78, width: 1 });

      g.moveTo(x + spread * 0.35, y - splash.radius * 0.24)
        .lineTo(x + spread * 1.15, y - 0.4)
        .stroke({ color: 0xe5f6ff, alpha: alpha * 0.78, width: 1 });
    }
  }

  async onDestroy(parent: any, afterDestroy: any) {
    this.tickLifecycle.end();
    await super.onDestroy(parent, afterDestroy);
  }
}

registerComponent("RainImpactLayer", RainImpactLayer);

const RainImpacts = (props: any) => createComponent("RainImpactLayer", props);

const PARTICLE_LAYER_INPUTS = [
  "width",
  "height",
  "cameraX",
  "cameraY",
  "speed",
  "windDirection",
  "windStrength",
  "density",
  "maxDrops",
  "colors",
  "particleSize",
  "haze",
] as const;

class WeatherParticleLayer extends DisplayObject(PixiContainer) {
  private tickLifecycle = new TickLifecycle();
  private field?: WeatherParticleField;
  private inputs: Record<string, any> = {};

  onUpdate(props: any) {
    super.onUpdate(props);
    for (const key of PARTICLE_LAYER_INPUTS) {
      if (props[key] !== undefined) this.inputs[key] = props[key];
    }
  }

  async onMount(element: any, index?: number) {
    const generation = this.tickLifecycle.begin();
    await super.onMount(element, index);
    if (this.destroyed || !this.tickLifecycle.isCurrent(generation)) return;
    for (const key of PARTICLE_LAYER_INPUTS) {
      const input = element.propObservables?.[key] ?? element.props[key];
      if (input !== undefined) this.inputs[key] = input;
    }
    this.field = new WeatherParticleField(element.props.effect);
    this.addChild(this.field);

    this.tickLifecycle.subscribe(element.props.context?.tick?.observable?.subscribe(({ value }: any) => {
      const read = (key: string) => resolveValue(this.inputs[key]);
      this.field!.update(value?.deltaTime ?? 16.67, {
        width: Number(read("width")) || 1000,
        height: Number(read("height")) || 1000,
        cameraX: Number(read("cameraX")) || 0,
        cameraY: Number(read("cameraY")) || 0,
        speed: read("speed"),
        windDirection: read("windDirection"),
        windStrength: read("windStrength"),
        density: read("density"),
        maxDrops: read("maxDrops"),
        colors: read("colors"),
        particleSize: read("particleSize"),
        haze: read("haze"),
      });
    }));
  }

  async onDestroy(parent: any, afterDestroy: any) {
    this.tickLifecycle.end();
    await super.onDestroy(parent, afterDestroy);
  }
}

registerComponent("WeatherParticleLayer", WeatherParticleLayer);

const WeatherParticles = (props: any) => createComponent("WeatherParticleLayer", props);

export const RAIN_PRESETS = {
  lightRain: { effect: "rain", speed: 0.35, windDirection: 0.1, windStrength: 0.15, density: 110, maxDrops: 90 },
  steadyRain: { effect: "rain", speed: 0.6, windDirection: 0.2, windStrength: 0.3, density: 180, maxDrops: 120 },
  stormRain: { effect: "rain", speed: 1.4, windDirection: 0.7, windStrength: 0.75, density: 300, maxDrops: 150 },
} as const;

export const SNOW_PRESETS = {
  lightSnow: { effect: "snow", speed: 0.35, windDirection: 0.1, windStrength: 0.18, density: 90, maxDrops: 100 },
  winterSnow: { effect: "snow", speed: 0.5, windDirection: 0.2, windStrength: 0.28, density: 150, maxDrops: 130 },
  blizzardSnow: { effect: "snow", speed: 1.1, windDirection: 0.8, windStrength: 0.75, density: 290, maxDrops: 160 },
} as const;

export const FOG_PRESETS = {
  rpgMorningMist: { effect: "fog", speed: 0.16, density: 0.62, height: 0.42, scale: 0.9, fogOpacity: 0.34, fogSoftness: 0.82 },
  rpgForestFog: { effect: "fog", speed: 0.22, density: 0.9, height: 0.58, scale: 1.15, fogOpacity: 0.42, fogSoftness: 0.72 },
  rpgSwampFog: { effect: "fog", speed: 0.14, density: 1.2, height: 0.5, scale: 1.3, fogOpacity: 0.52, fogSoftness: 0.62 },
  rpgNightFog: { effect: "fog", speed: 0.12, density: 0.95, height: 0.56, scale: 1.1, fogOpacity: 0.46, fogSoftness: 0.78 },
  rpgHeavyFog: { effect: "fog", speed: 0.1, density: 1.5, height: 0.68, scale: 1.45, fogOpacity: 0.62, fogSoftness: 0.7 },
} as const;

export const CLOUD_PRESETS = {
  lightClouds: { effect: "cloud", speed: 0.16, density: 0.58, height: 0.72, scale: 0.82, shadowIntensity: 0.42, shadowSoftness: 0.68, sunIntensity: 0.0, sunAngle: 0.84, raySpread: 0.92, rayTwinkle: 0.25, rayTwinkleSpeed: 0.9 },
  overcastClouds: { effect: "cloud", speed: 0.12, density: 0.95, height: 0.86, scale: 0.95, shadowIntensity: 0.48, shadowSoftness: 0.74, sunIntensity: 0.0, sunAngle: 0.95, raySpread: 1.15, rayTwinkle: 0.18, rayTwinkleSpeed: 0.7 },
  stormClouds: { effect: "cloud", speed: 0.2, density: 1.25, height: 0.94, scale: 1.15, shadowIntensity: 0.6, shadowSoftness: 0.52, sunIntensity: 0.0, sunAngle: 1.08, raySpread: 1.35, rayTwinkle: 0.12, rayTwinkleSpeed: 0.6 },
  goldenHourRays: { effect: "cloud", speed: 0.14, density: 0.72, height: 0.82, scale: 0.88, shadowIntensity: 0.4, shadowSoftness: 0.62, sunIntensity: 0.75, sunAngle: 0.72, raySpread: 0.78, rayTwinkle: 0.78, rayTwinkleSpeed: 1.4 },
  sunnySoftRays: { effect: "cloud", speed: 0.13, density: 0.62, height: 0.76, scale: 0.78, shadowIntensity: 0.32, shadowSoftness: 0.76, sunIntensity: 0.45, sunAngle: 0.8, raySpread: 0.95, rayTwinkle: 0.35, rayTwinkleSpeed: 0.95 },
  sunsetTwinkleRays: { effect: "cloud", speed: 0.1, density: 0.74, height: 0.84, scale: 0.9, shadowIntensity: 0.42, shadowSoftness: 0.64, sunIntensity: 0.8, sunAngle: 0.64, raySpread: 0.8, rayTwinkle: 1.0, rayTwinkleSpeed: 1.6 },
  dramaticCrepuscularRays: { effect: "cloud", speed: 0.11, density: 0.9, height: 0.9, scale: 1.0, shadowIntensity: 0.52, shadowSoftness: 0.48, sunIntensity: 0.95, sunAngle: 0.7, raySpread: 0.68, rayTwinkle: 0.6, rayTwinkleSpeed: 1.2 },
  morningHazeRays: { effect: "cloud", speed: 0.09, density: 0.55, height: 0.7, scale: 0.74, shadowIntensity: 0.3, shadowSoftness: 0.82, sunIntensity: 0.3, sunAngle: 0.9, raySpread: 1.05, rayTwinkle: 0.42, rayTwinkleSpeed: 0.8 },
  naturalClouds: { effect: "cloud", speed: 0.11, density: 0.62, height: 0.64, scale: 0.95, shadowIntensity: 0.36, shadowSoftness: 0.7, cloudOpacity: 0.8, cloudAltitude: 0.62, sunIntensity: 0.0, sunAngle: 0.78, raySpread: 0.95, rayTwinkle: 0.2, rayTwinkleSpeed: 0.8 },
} as const;

export const RAYS_PRESETS = {
  morningSunRays: { effect: "rays", speed: 0.3, sunIntensity: 0.8, sunAngle: 0.9, raySpread: 1.1, rayTwinkle: 0.4, rayTwinkleSpeed: 0.8, rayFan: 0.2, rayLength: 1, rayDust: 0.5, rayColor: "#fff4d6" },
  goldenHourShafts: { effect: "rays", speed: 0.25, sunIntensity: 1.2, sunAngle: 0.55, raySpread: 0.9, rayTwinkle: 0.6, rayTwinkleSpeed: 0.9, rayFan: 0.35, rayLength: 1.4, rayDust: 0.6, rayColor: "#ffc870" },
  forestLightShafts: { effect: "rays", speed: 0.2, sunIntensity: 1.0, sunAngle: 1.2, raySpread: 0.55, rayTwinkle: 0.8, rayTwinkleSpeed: 0.7, rayFan: 0, rayLength: 1.2, rayDust: 1, rayColor: "#f5ffd0" },
  moonbeams: { effect: "rays", speed: 0.15, sunIntensity: 0.75, sunAngle: 1.0, raySpread: 1.2, rayTwinkle: 0.3, rayTwinkleSpeed: 0.5, rayFan: 0.15, rayLength: 1, rayDust: 0.4, rayColor: "#b8d4ff" },
  holyRays: { effect: "rays", speed: 0.5, sunIntensity: 1.6, sunAngle: 1.35, raySpread: 0.8, rayTwinkle: 0.9, rayTwinkleSpeed: 1.2, rayFan: 0.9, rayLength: 2, rayDust: 0.8, rayColor: "#fff6dc" },
  radiantBeams: { effect: "rays", speed: 1.2, sunIntensity: 2, sunAngle: 0.7, raySpread: 0.6, rayTwinkle: 1.2, rayTwinkleSpeed: 1.8, rayFan: 1, rayLength: 2, rayDust: 0.3, rayColor: "#ffe89a" },
} as const;

export const VOLCANO_PRESETS = {
  volcanoEmbers: { effect: "embers", speed: 0.5, windDirection: 0.3, windStrength: 0.2, density: 110, maxDrops: 140 },
  eruptionEmbers: { effect: "embers", speed: 1.1, windDirection: 0.6, windStrength: 0.55, density: 260, maxDrops: 280, haze: 2 },
  ashfall: { effect: "ash", speed: 0.45, windDirection: 0.4, windStrength: 0.3, density: 150, maxDrops: 220 },
} as const;

export const AUTUMN_PRESETS = {
  autumnLeaves: { effect: "leaves", speed: 0.45, windDirection: 0.4, windStrength: 0.25, density: 90, maxDrops: 60 },
  autumnGust: { effect: "leaves", speed: 0.9, windDirection: 1, windStrength: 0.8, density: 200, maxDrops: 120 },
  sakuraPetals: { effect: "petals", speed: 0.4, windDirection: 0.5, windStrength: 0.3, density: 110, maxDrops: 110 },
  sakuraStorm: { effect: "petals", speed: 0.85, windDirection: 1, windStrength: 0.75, density: 260, maxDrops: 220 },
} as const;

export const AMBIENT_PRESETS = {
  summerFireflies: { effect: "fireflies", speed: 0.4, windDirection: 0, windStrength: 0, density: 110, maxDrops: 60 },
  swampFireflies: { effect: "fireflies", speed: 0.3, windDirection: 0, windStrength: 0, density: 200, maxDrops: 110, colors: ["#b8ff7a", "#7affc8", "#e8ff8a"] },
  forestSpores: { effect: "spores", speed: 0.4, windDirection: 0.2, windStrength: 0.1, density: 120, maxDrops: 110 },
  enchantedSpores: { effect: "spores", speed: 0.5, windDirection: 0, windStrength: 0, density: 200, maxDrops: 160, colors: ["#ffd6ff", "#c9a6ff", "#8fd3ff"] },
} as const;

export const DESERT_PRESETS = {
  dustWind: { effect: "sand", speed: 0.4, windDirection: 1, windStrength: 0.3, density: 80, maxDrops: 120, haze: 0.5 },
  sandstorm: { effect: "sand", speed: 1, windDirection: 1, windStrength: 0.9, density: 320, maxDrops: 420, haze: 1.6 },
} as const;

export const WEATHER_PRESETS = {
  rain: RAIN_PRESETS,
  snow: SNOW_PRESETS,
  fog: FOG_PRESETS,
  cloud: CLOUD_PRESETS,
  rays: RAYS_PRESETS,
  volcano: VOLCANO_PRESETS,
  autumn: AUTUMN_PRESETS,
  ambient: AMBIENT_PRESETS,
  desert: DESERT_PRESETS,
} as const;

type WeatherPresetGroups = typeof WEATHER_PRESETS;
export type WeatherPresetName = {
  [G in keyof WeatherPresetGroups]: keyof WeatherPresetGroups[G];
}[keyof WeatherPresetGroups];

export function getWeatherPreset(name: string): Record<string, any> | undefined {
  for (const group of Object.values(WEATHER_PRESETS)) {
    if (name in group) return (group as Record<string, any>)[name];
  }
  return undefined;
}

/**
 * Applies `preset` values under the explicitly passed props,
 * so `<Weather preset="autumnGust" windDirection={-1} />` only overrides the wind.
 */
function applyWeatherPreset(options: any) {
  if (!options || typeof options !== "object" || !("preset" in options)) return options;
  const { preset, ...rest } = options;
  const presetValue = resolveValue(preset);
  const values = typeof presetValue === "string" ? getWeatherPreset(presetValue) : presetValue;
  if (typeof presetValue === "string" && !values) {
    throw new Error(`Unknown weather preset: ${presetValue}`);
  }
  return { ...(values ?? {}), ...rest };
}


/**
 * Weather Effect Component (optimized)
 */
export const WeatherEffect = (options: any) => {
  const { props, rest: meshProps } = useReplaceableProps(applyWeatherPreset(options), {
    effect: "rain",
    speed: 0.5,
    windDirection: 0,
    windStrength: 0.2,
    density: 120,  // Reduced default density for better performance
    maxDrops: 80,  // Reduced default maxDrops for better performance
    topDown: true,  // Full-screen rain tuned for top-down maps by default
    height: 1,  // Fog/cloud bank fullness (0 = sparse, 1 = full)
    scale: 2,  // Fog noise scale parameter
    fogOpacity: 0.38,  // Maximum fog opacity
    fogSoftness: 0.7,  // Fog bank edge softness
    shadowIntensity: 0.38,  // Cloud shadow opacity on the ground
    shadowSoftness: 0.65,  // Cloud shadow edge softness
    cloudOpacity: 0,  // Optional visible overhead cloud layer
    cloudAltitude: 0.55,  // Cloud-to-shadow projection distance
    sunIntensity: 0.85,  // Cloud sunlight shaft intensity
    sunAngle: 0.85,  // Cloud sunlight direction angle in radians
    raySpread: 1,  // Cloud sunlight ray spread
    rayTwinkle: 0.45,  // Cloud sunlight twinkle amount
    rayTwinkleSpeed: 1,  // Cloud sunlight twinkle speed
    rayColor: "#fff1c7",  // Rays: light color
    rayFan: 0,  // Rays: 0 = parallel sun shafts, 1 = fan opening from a corner
    rayLength: 1,  // Rays: how far beams travel before fading
    rayDust: 0.6,  // Rays: amount of lit dust motes
    colors: undefined,  // Particle effects: custom tint palette
    particleSize: 1,  // Particle effects: size multiplier
    haze: 1,  // Particle effects: background haze multiplier (embers, ash, sand)
    resolution: undefined,
  });
  const {
    effect: effectSignal,
    speed: speedSignal,
    windDirection: windDirectionSignal,
    windStrength: windStrengthSignal,
    density: densitySignal,
    maxDrops: maxDropsSignal,
    topDown: topDownSignal,
    height: heightSignal,
    scale: scaleSignal,
    fogOpacity: fogOpacitySignal,
    fogSoftness: fogSoftnessSignal,
    shadowIntensity: shadowIntensitySignal,
    shadowSoftness: shadowSoftnessSignal,
    cloudOpacity: cloudOpacitySignal,
    cloudAltitude: cloudAltitudeSignal,
    sunIntensity: sunIntensitySignal,
    sunAngle: sunAngleSignal,
    raySpread: raySpreadSignal,
    rayTwinkle: rayTwinkleSignal,
    rayTwinkleSpeed: rayTwinkleSpeedSignal,
    rayColor: rayColorSignal,
    rayFan: rayFanSignal,
    rayLength: rayLengthSignal,
    rayDust: rayDustSignal,
    colors,
    particleSize,
    haze,
  } = props;

  // Auto-detect resolution from canvas if not provided
  const defaultResolution = signal([1000, 1000]);
  const viewWidth = signal(defaultResolution()[0]);
  const viewHeight = signal(defaultResolution()[1]);
  const originX = signal(0);
  const originY = signal(0);
  let viewportRef: any;
  const resolutionSignal = () => props.resolution() ?? defaultResolution();

  // Try to get canvas size from context if available
  mount((element) => {
    const context = element.props.context;
    let parent = element.parent;
    let isInsideViewport = false;
    while (parent) {
      if (parent.tag === "Viewport") {
        isInsideViewport = true;
        break;
      }
      parent = parent.parent;
    }
    viewportRef = isInsideViewport ? context?.viewport : undefined;
    if (viewportRef?.getVisibleBounds) {
      const bounds = viewportRef.getVisibleBounds();
      if (bounds && bounds.width > 0 && bounds.height > 0) {
        defaultResolution.set([bounds.width, bounds.height]);
        viewWidth.set(bounds.width);
        viewHeight.set(bounds.height);
        originX.set(bounds.x);
        originY.set(bounds.y);
      }
    }
    if (context?.canvasSize) {
      watchEffect(() => {
        const size = context.canvasSize();
        if (size && size.width > 0 && size.height > 0) {
          if (!viewportRef?.getVisibleBounds) {
            defaultResolution.set([size.width, size.height]);
            viewWidth.set(size.width);
            viewHeight.set(size.height);
            originX.set(0);
            originY.set(0);
          }
        }
      });
    }
  });

  const colorToVec3 = (value: any) => {
    if (typeof value === "number") return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
    const hex = String(value ?? "#fff1c7").trim().replace("#", "");
    const full = hex.length === 3 ? hex.split("").map((char) => char + char).join("") : hex;
    const parsed = parseInt(full, 16);
    return Number.isFinite(parsed) ? colorToVec3(parsed) : [1, 0.945, 0.78];
  };

  const normalizeHeightValue = (value: any) =>
    typeof value === "number" && Number.isFinite(value) ? value : 1.0;
  const normalizeSunIntensityValue = (value: any) =>
    typeof value === "number" && Number.isFinite(value) ? Math.max(0, value) : 0.85;
  const normalizeFogOpacityValue = (value: any) =>
    typeof value === "number" && Number.isFinite(value) ? Math.min(Math.max(value, 0), 0.72) : 0.38;
  const normalizeFogSoftnessValue = (value: any) =>
    typeof value === "number" && Number.isFinite(value) ? Math.min(Math.max(value, 0), 1) : 0.7;
  const normalizeShadowIntensityValue = (value: any) =>
    typeof value === "number" && Number.isFinite(value) ? Math.min(Math.max(value, 0), 0.65) : 0.38;
  const normalizeShadowSoftnessValue = (value: any) =>
    typeof value === "number" && Number.isFinite(value) ? Math.min(Math.max(value, 0), 1) : 0.65;
  const normalizeCloudOpacityValue = (value: any) =>
    typeof value === "number" && Number.isFinite(value) ? Math.min(Math.max(value, 0), 0.95) : 0;
  const normalizeCloudAltitudeValue = (value: any) =>
    typeof value === "number" && Number.isFinite(value) ? Math.min(Math.max(value, 0), 1) : 0.55;
  const normalizeSunAngleValue = (value: any) =>
    typeof value === "number" && Number.isFinite(value) ? value : 0.85;
  const normalizeRaySpreadValue = (value: any) =>
    typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 1.0;
  const normalizeRayTwinkleValue = (value: any) =>
    typeof value === "number" && Number.isFinite(value) ? Math.max(0, value) : 0.45;
  const normalizeRayTwinkleSpeedValue = (value: any) =>
    typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 1.0;
  const normalizeTopDownValue = (value: any) =>
    value === false || value === 0 ? 0 : 1;
  const sunDirectionFromAngle = (angle: number) => [Math.cos(angle), Math.sin(angle)];
  const normalizeResolutionValue = (value: any) => {
    if (!Array.isArray(value)) return [1, 1];
    const width =
      typeof value[0] === "number" && Number.isFinite(value[0]) && value[0] > 0
        ? value[0]
        : 1;
    const height =
      typeof value[1] === "number" && Number.isFinite(value[1]) && value[1] > 0
        ? value[1]
        : 1;
    return [width, height];
  };

  /** What draws an effect: the effects with a shader share one mesh, the others have their own component. */
  const rendererOf = (effect: string) => (SHADER_EFFECTS.has(effect) ? "shader" : effect);
  const isKnownEffect = (effect: string) =>
    effect === "rain" || SHADER_EFFECTS.has(effect) || isWeatherParticleEffect(effect);

  if (!isKnownEffect(effectSignal())) {
    throw new Error(
      `Unknown weather effect: ${effectSignal()}. Supported: rain, snow, fog, cloud, rays, ${WEATHER_PARTICLE_EFFECTS.join(", ")}`
    );
  }
  const renderer = signal(rendererOf(effectSignal()));

  tick(() => {
    const effect = effectSignal();
    if (isKnownEffect(effect) && rendererOf(effect) !== renderer()) renderer.set(rendererOf(effect));

    // Keep the weather layer on the visible area when placed inside a Viewport
    if (viewportRef?.getVisibleBounds) {
      const bounds = viewportRef.getVisibleBounds();
      if (bounds && bounds.width > 0 && bounds.height > 0) {
        const nextWidth = bounds.width;
        const nextHeight = bounds.height;
        const nextOriginX = bounds.x;
        const nextOriginY = bounds.y;
        if (nextWidth !== viewWidth()) viewWidth.set(nextWidth);
        if (nextHeight !== viewHeight()) viewHeight.set(nextHeight);
        if (nextOriginX !== originX()) originX.set(nextOriginX);
        if (nextOriginY !== originY()) originY.set(nextOriginY);
        const currentResolution = defaultResolution();
        if (currentResolution[0] !== nextWidth || currentResolution[1] !== nextHeight) {
          defaultResolution.set([nextWidth, nextHeight]);
        }
      }
    }
  });

  const createParticles = (effect: WeatherParticleEffect) =>
    h(Container, {
      width: viewWidth,
      height: viewHeight,
    },
      h(WeatherParticles, {
        effect,
        width: viewWidth,
        height: viewHeight,
        cameraX: originX,
        cameraY: originY,
        speed: speedSignal,
        windDirection: windDirectionSignal,
        windStrength: windStrengthSignal,
        density: densitySignal,
        maxDrops: maxDropsSignal,
        colors,
        particleSize,
        haze,
      })
    );

  const createRain = () =>
    h(Container, {
      width: viewWidth,
      height: viewHeight,
    },
      h(RainLayer, {
        texture: createRainTexture(11),
        width: viewWidth,
        height: viewHeight,
        speed: speedSignal,
        windDirection: windDirectionSignal,
        windStrength: windStrengthSignal,
        density: densitySignal,
        maxDrops: maxDropsSignal,
        topDown: topDownSignal,
        fallScale: 1.08,
        topDownTileScale: { x: 0.92, y: 0.92 },
        sideTileScale: { x: 1.08, y: 1.18 },
        topDownAlpha: 0.58,
        sideAlpha: 0.48,
        blendMode: "screen",
        startX: 0,
        startY: 0,
      }),
      h(RainLayer, {
        texture: createRainTexture(29),
        width: viewWidth,
        height: viewHeight,
        speed: speedSignal,
        windDirection: windDirectionSignal,
        windStrength: windStrengthSignal,
        density: densitySignal,
        maxDrops: maxDropsSignal,
        topDown: topDownSignal,
        fallScale: 0.82,
        topDownTileScale: { x: 1.25, y: 1.25 },
        sideTileScale: { x: 1.42, y: 1.55 },
        topDownAlpha: 0.38,
        sideAlpha: 0.3,
        blendMode: "screen",
        startX: 53,
        startY: 37,
      }),
      h(RainLayer, {
        texture: createRainTexture(47),
        width: viewWidth,
        height: viewHeight,
        speed: speedSignal,
        windDirection: windDirectionSignal,
        windStrength: windStrengthSignal,
        density: densitySignal,
        maxDrops: maxDropsSignal,
        topDown: topDownSignal,
        fallScale: 0.64,
        topDownTileScale: { x: 1.7, y: 1.7 },
        sideTileScale: { x: 1.9, y: 2.1 },
        topDownAlpha: 0.24,
        sideAlpha: 0.18,
        blendMode: "screen",
        startX: 101,
        startY: 73,
      }),
      h(RainImpacts, {
        width: viewWidth,
        height: viewHeight,
        speed: speedSignal,
        density: densitySignal,
        maxDrops: maxDropsSignal,
        topDown: topDownSignal,
        windDirection: windDirectionSignal,
        windStrength: windStrengthSignal,
        blendMode: "screen",
      })
    );

  const ShaderLayer = (_props: any) => {
    /** Makes the shader of an effect, with the current props. */
    const createEffectShader = (effect: string) => {
      let glProgram;
      let uniformConfig;

      if (effect === 'snow') {
        glProgram = createSnowShader();
        uniformConfig = {
          uTime: { value: 0, type: "f32" },
          uViewSize: { value: normalizeResolutionValue(resolutionSignal()), type: "vec2<f32>" },
          uSnowSpeed: { value: speedSignal(), type: "f32" },
          uWindDirection: { value: windDirectionSignal(), type: "f32" },
          uWindStrength: { value: windStrengthSignal(), type: "f32" },
          uSnowDensity: { value: densitySignal(), type: "f32" },
          uMaxFlakes: { value: maxDropsSignal(), type: "f32" },
          uViewportOrigin: { value: [originX(), originY()], type: "vec2<f32>" },
        };
      } else if (effect === 'fog') {
        glProgram = createFogShader();
        uniformConfig = {
          uTime: { value: 0, type: "f32" },
          uViewSize: { value: normalizeResolutionValue(resolutionSignal()), type: "vec2<f32>" },
          uSpeed: { value: speedSignal(), type: "f32" },
          uScale: { value: scaleSignal(), type: "f32" },
          uDensity: { value: densitySignal(), type: "f32" },
          uHeight: { value: normalizeHeightValue(heightSignal()), type: "f32" },
          uFogOpacity: { value: normalizeFogOpacityValue(fogOpacitySignal()), type: "f32" },
          uFogSoftness: { value: normalizeFogSoftnessValue(fogSoftnessSignal()), type: "f32" },
          uViewportOrigin: { value: [originX(), originY()], type: "vec2<f32>" },
        };
      } else if (effect === 'cloud') {
        const initialSunAngle = normalizeSunAngleValue(sunAngleSignal());
        glProgram = createCloudShader();
        uniformConfig = {
          uTime: { value: 0, type: "f32" },
          uViewSize: { value: normalizeResolutionValue(resolutionSignal()), type: "vec2<f32>" },
          uSpeed: { value: speedSignal(), type: "f32" },
          uScale: { value: scaleSignal(), type: "f32" },
          uDensity: { value: densitySignal(), type: "f32" },
          uHeight: { value: normalizeHeightValue(heightSignal()), type: "f32" },
          uViewportOrigin: { value: [originX(), originY()], type: "vec2<f32>" },
          uShadowIntensity: { value: normalizeShadowIntensityValue(shadowIntensitySignal()), type: "f32" },
          uShadowSoftness: { value: normalizeShadowSoftnessValue(shadowSoftnessSignal()), type: "f32" },
          uCloudOpacity: { value: normalizeCloudOpacityValue(cloudOpacitySignal()), type: "f32" },
          uCloudAltitude: { value: normalizeCloudAltitudeValue(cloudAltitudeSignal()), type: "f32" },
          uSunIntensity: { value: normalizeSunIntensityValue(sunIntensitySignal()), type: "f32" },
          uSunDirection: { value: sunDirectionFromAngle(initialSunAngle), type: "vec2<f32>" },
          uRaySpread: { value: normalizeRaySpreadValue(raySpreadSignal()), type: "f32" },
          uRayTwinkle: { value: normalizeRayTwinkleValue(rayTwinkleSignal()), type: "f32" },
          uRayTwinkleSpeed: { value: normalizeRayTwinkleSpeedValue(rayTwinkleSpeedSignal()), type: "f32" },
        };
      } else if (effect === 'rays') {
        glProgram = createRaysShader();
        uniformConfig = {
          uTime: { value: 0, type: "f32" },
          uViewSize: { value: normalizeResolutionValue(resolutionSignal()), type: "vec2<f32>" },
          uSpeed: { value: speedSignal(), type: "f32" },
          uSunIntensity: { value: normalizeSunIntensityValue(sunIntensitySignal()), type: "f32" },
          uSunDirection: { value: sunDirectionFromAngle(normalizeSunAngleValue(sunAngleSignal())), type: "vec2<f32>" },
          uRaySpread: { value: normalizeRaySpreadValue(raySpreadSignal()), type: "f32" },
          uRayTwinkle: { value: normalizeRayTwinkleValue(rayTwinkleSignal()), type: "f32" },
          uRayTwinkleSpeed: { value: normalizeRayTwinkleSpeedValue(rayTwinkleSpeedSignal()), type: "f32" },
          uRayFan: { value: Number(rayFanSignal()) || 0, type: "f32" },
          uRayLength: { value: Number(rayLengthSignal()) || 1, type: "f32" },
          uRayDust: { value: Number(rayDustSignal()) || 0, type: "f32" },
          uRayColor: { value: colorToVec3(rayColorSignal()), type: "vec3<f32>" },
        };
      } else {
        throw new Error(
          `Unknown weather effect: ${effect}. Supported: rain, snow, fog, cloud, rays, ${WEATHER_PARTICLE_EFFECTS.join(", ")}`
        );
      }

      // `uViewSize`, not `uResolution`: PixiJS has a global uniform of that name (the screen size) that replaces it
      const uniformGroup = new UniformGroup(uniformConfig as any);

      return {
        uniformGroup,
        shader: new Shader({
          glProgram,
          resources: { uniforms: uniformGroup },
        }),
      };
    };

    let shaderEffect: string = effectSignal();
    let { uniformGroup, shader } = createEffectShader(shaderEffect);
    const shaderVersion = signal(0);

    const geometry = new Geometry({
      attributes: {
        aPosition: [0, 0, 1, 0, 1, 1, 0, 1],
        aUV: [0, 0, 1, 0, 1, 1, 0, 1],
      },
      indexBuffer: [0, 1, 2, 0, 2, 3],
    });

    // Initialize time with a random offset to prevent initial clustering
    let timeAccumulator = Math.random() * 10.0;

    // Cache previous values to avoid unnecessary uniform updates
    let prevResolution = [...normalizeResolutionValue(resolutionSignal())];
    let prevWindDirection = windDirectionSignal();
    let prevWindStrength = windStrengthSignal();
    let prevSpeed = speedSignal();
    let prevDensity = densitySignal();
    let prevMaxDrops = maxDropsSignal();
    let prevTopDown = normalizeTopDownValue(topDownSignal());
    let prevHeight = heightSignal();
    let prevScale = scaleSignal();
    let prevFogOpacity = normalizeFogOpacityValue(fogOpacitySignal());
    let prevFogSoftness = normalizeFogSoftnessValue(fogSoftnessSignal());
    let prevSunIntensity = normalizeSunIntensityValue(sunIntensitySignal());
    let prevShadowIntensity = normalizeShadowIntensityValue(shadowIntensitySignal());
    let prevShadowSoftness = normalizeShadowSoftnessValue(shadowSoftnessSignal());
    let prevCloudOpacity = normalizeCloudOpacityValue(cloudOpacitySignal());
    let prevCloudAltitude = normalizeCloudAltitudeValue(cloudAltitudeSignal());
    let prevSunAngle = normalizeSunAngleValue(sunAngleSignal());
    let prevRaySpread = normalizeRaySpreadValue(raySpreadSignal());
    let prevRayTwinkle = normalizeRayTwinkleValue(rayTwinkleSignal());
    let prevRayTwinkleSpeed = normalizeRayTwinkleSpeedValue(rayTwinkleSpeedSignal());
    let prevRayColor = rayColorSignal();
    let prevOriginX = originX();
    let prevOriginY = originY();

    tick(({ deltaTime }) => {
      // The effects drawn by a shader replace each other on the same mesh
      const currentEffect = effectSignal();
      if (currentEffect !== shaderEffect && SHADER_EFFECTS.has(currentEffect)) {
        shaderEffect = currentEffect;
        ({ uniformGroup, shader } = createEffectShader(currentEffect));
        shaderVersion.update((version) => version + 1);
      }

      // Always update time (required for animation)
      timeAccumulator += deltaTime / 600;
      uniformGroup.uniforms.uTime = timeAccumulator;

      // Only update resolution if it changed
      const currentResolution = normalizeResolutionValue(resolutionSignal());
      if (currentResolution[0] !== prevResolution[0] || currentResolution[1] !== prevResolution[1]) {
        uniformGroup.uniforms.uViewSize = currentResolution;
        prevResolution = [...currentResolution];
      }

      if (shaderEffect === 'fog' || shaderEffect === 'cloud' || shaderEffect === 'snow') {
        const currentOriginX = originX();
        const currentOriginY = originY();
        if (currentOriginX !== prevOriginX || currentOriginY !== prevOriginY) {
          uniformGroup.uniforms.uViewportOrigin = [currentOriginX, currentOriginY];
          prevOriginX = currentOriginX;
          prevOriginY = currentOriginY;
        }
      }

      // Only update wind if it changed
      const currentWindDirection = windDirectionSignal();
      if (currentWindDirection !== prevWindDirection) {
        uniformGroup.uniforms.uWindDirection = currentWindDirection;
        prevWindDirection = currentWindDirection;
      }

      // Update wind strength only for rain and snow (fog doesn't use it)
      if (shaderEffect === 'rain' || shaderEffect === 'snow') {
        const currentWindStrength = windStrengthSignal();
        if (currentWindStrength !== prevWindStrength) {
          uniformGroup.uniforms.uWindStrength = currentWindStrength;
          prevWindStrength = currentWindStrength;
        }
      }

      if (shaderEffect === 'rain') {
        // Only update rain-specific uniforms if they changed
        const currentSpeed = speedSignal();
        if (currentSpeed !== prevSpeed) {
          uniformGroup.uniforms.uRainSpeed = currentSpeed;
          prevSpeed = currentSpeed;
        }

        const currentDensity = densitySignal();
        if (currentDensity !== prevDensity) {
          uniformGroup.uniforms.uRainDensity = currentDensity;
          prevDensity = currentDensity;
        }

        const currentMaxDrops = maxDropsSignal();
        if (currentMaxDrops !== prevMaxDrops) {
          uniformGroup.uniforms.uMaxDrops = currentMaxDrops;
          prevMaxDrops = currentMaxDrops;
        }

        const currentTopDown = normalizeTopDownValue(topDownSignal());
        if (currentTopDown !== prevTopDown) {
          uniformGroup.uniforms.uRainTopDown = currentTopDown;
          prevTopDown = currentTopDown;
        }
      } else if (shaderEffect === 'snow') {
        // Only update snow-specific uniforms if they changed
        const currentSpeed = speedSignal();
        if (currentSpeed !== prevSpeed) {
          uniformGroup.uniforms.uSnowSpeed = currentSpeed;
          prevSpeed = currentSpeed;
        }

        const currentDensity = densitySignal();
        if (currentDensity !== prevDensity) {
          uniformGroup.uniforms.uSnowDensity = currentDensity;
          prevDensity = currentDensity;
        }

        const currentMaxDrops = maxDropsSignal();
        if (currentMaxDrops !== prevMaxDrops) {
          uniformGroup.uniforms.uMaxFlakes = currentMaxDrops;
          prevMaxDrops = currentMaxDrops;
        }
      } else if (shaderEffect === 'rays') {
        const uniforms = uniformGroup.uniforms;
        uniforms.uSpeed = speedSignal();
        uniforms.uSunIntensity = normalizeSunIntensityValue(sunIntensitySignal());
        const currentSunAngle = normalizeSunAngleValue(sunAngleSignal());
        if (currentSunAngle !== prevSunAngle) {
          uniforms.uSunDirection = sunDirectionFromAngle(currentSunAngle);
          prevSunAngle = currentSunAngle;
        }
        uniforms.uRaySpread = normalizeRaySpreadValue(raySpreadSignal());
        uniforms.uRayTwinkle = normalizeRayTwinkleValue(rayTwinkleSignal());
        uniforms.uRayTwinkleSpeed = normalizeRayTwinkleSpeedValue(rayTwinkleSpeedSignal());
        uniforms.uRayFan = Number(rayFanSignal()) || 0;
        uniforms.uRayLength = Number(rayLengthSignal()) || 1;
        uniforms.uRayDust = Number(rayDustSignal()) || 0;
        const currentRayColor = rayColorSignal();
        if (currentRayColor !== prevRayColor) {
          uniforms.uRayColor = colorToVec3(currentRayColor);
          prevRayColor = currentRayColor;
        }
      } else if (shaderEffect === 'fog' || shaderEffect === 'cloud') {
        // Only update fog-specific uniforms if they changed
        const currentSpeed = speedSignal();
        if (currentSpeed !== prevSpeed) {
          uniformGroup.uniforms.uSpeed = currentSpeed;
          prevSpeed = currentSpeed;
        }

        const currentScale = scaleSignal();
        if (currentScale !== prevScale) {
          uniformGroup.uniforms.uScale = currentScale;
          prevScale = currentScale;
        }

        const currentDensity = densitySignal();
        if (currentDensity !== prevDensity) {
          uniformGroup.uniforms.uDensity = currentDensity;
          prevDensity = currentDensity;
        }

        const currentHeight = normalizeHeightValue(heightSignal());
        if (currentHeight !== prevHeight) {
          uniformGroup.uniforms.uHeight = currentHeight;
          prevHeight = currentHeight;
        }

        if (shaderEffect === 'fog') {
          const currentFogOpacity = normalizeFogOpacityValue(fogOpacitySignal());
          if (currentFogOpacity !== prevFogOpacity) {
            uniformGroup.uniforms.uFogOpacity = currentFogOpacity;
            prevFogOpacity = currentFogOpacity;
          }

          const currentFogSoftness = normalizeFogSoftnessValue(fogSoftnessSignal());
          if (currentFogSoftness !== prevFogSoftness) {
            uniformGroup.uniforms.uFogSoftness = currentFogSoftness;
            prevFogSoftness = currentFogSoftness;
          }
        }

        if (shaderEffect === 'cloud') {
          const currentShadowIntensity = normalizeShadowIntensityValue(shadowIntensitySignal());
          if (currentShadowIntensity !== prevShadowIntensity) {
            uniformGroup.uniforms.uShadowIntensity = currentShadowIntensity;
            prevShadowIntensity = currentShadowIntensity;
          }

          const currentShadowSoftness = normalizeShadowSoftnessValue(shadowSoftnessSignal());
          if (currentShadowSoftness !== prevShadowSoftness) {
            uniformGroup.uniforms.uShadowSoftness = currentShadowSoftness;
            prevShadowSoftness = currentShadowSoftness;
          }

          const currentCloudOpacity = normalizeCloudOpacityValue(cloudOpacitySignal());
          if (currentCloudOpacity !== prevCloudOpacity) {
            uniformGroup.uniforms.uCloudOpacity = currentCloudOpacity;
            prevCloudOpacity = currentCloudOpacity;
          }

          const currentCloudAltitude = normalizeCloudAltitudeValue(cloudAltitudeSignal());
          if (currentCloudAltitude !== prevCloudAltitude) {
            uniformGroup.uniforms.uCloudAltitude = currentCloudAltitude;
            prevCloudAltitude = currentCloudAltitude;
          }

          const currentSunIntensity = normalizeSunIntensityValue(sunIntensitySignal());
          if (currentSunIntensity !== prevSunIntensity) {
            uniformGroup.uniforms.uSunIntensity = currentSunIntensity;
            prevSunIntensity = currentSunIntensity;
          }

          const currentSunAngle = normalizeSunAngleValue(sunAngleSignal());
          if (currentSunAngle !== prevSunAngle) {
            uniformGroup.uniforms.uSunDirection = sunDirectionFromAngle(currentSunAngle);
            prevSunAngle = currentSunAngle;
          }

          const currentRaySpread = normalizeRaySpreadValue(raySpreadSignal());
          if (currentRaySpread !== prevRaySpread) {
            uniformGroup.uniforms.uRaySpread = currentRaySpread;
            prevRaySpread = currentRaySpread;
          }

          const currentRayTwinkle = normalizeRayTwinkleValue(rayTwinkleSignal());
          if (currentRayTwinkle !== prevRayTwinkle) {
            uniformGroup.uniforms.uRayTwinkle = currentRayTwinkle;
            prevRayTwinkle = currentRayTwinkle;
          }

          const currentRayTwinkleSpeed = normalizeRayTwinkleSpeedValue(rayTwinkleSpeedSignal());
          if (currentRayTwinkleSpeed !== prevRayTwinkleSpeed) {
            uniformGroup.uniforms.uRayTwinkleSpeed = currentRayTwinkleSpeed;
            prevRayTwinkleSpeed = currentRayTwinkleSpeed;
          }
        }
      }
    });

    return h(Mesh, {
      blendMode: computed(() => {
        shaderVersion();
        return shaderEffect === 'rays' && !("blendMode" in meshProps) ? "add" : "inherit";
      }),
      geometry,
      shader: computed(() => {
        shaderVersion();
        return shader;
      }),
      width: viewWidth,
      height: viewHeight,
    });
  };

  const createRenderer = (name: string): any => {
    if (name === "shader") return h(ShaderLayer, {});
    return name === "rain" ? createRain() : createParticles(name as WeatherParticleEffect);
  };

  const { width: _width, ...layerProps } = meshProps;
  return h(Container, {
    ...layerProps,
    x: originX,
    y: originY,
  }, loop(computed(() => [renderer()]), createRenderer) as any);
};

export const Weather = WeatherEffect;
