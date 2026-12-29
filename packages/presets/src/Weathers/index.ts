import {
  Container,
  createComponent,
  DisplayObject,
  tick,
  h,
  Mesh,
  Sprite,
  registerComponent,
  signal,
  computed,
  loop,
  mount,
} from "canvasengine";
import {
  Container as PixiContainer,
  Geometry,
  type GlProgram,
  Graphics as PixiGraphics,
  Shader,
  TilingSprite as PixiTilingSprite,
  Texture,
  UniformGroup,
} from "pixi.js";
import { useReplaceableProps } from "../replaceableProps";
import { addGust, ambienceLight, gustAt, toTint } from "./atmosphere";
import { createSnowShader } from "./snow";
import { createFogShader, createCloudShader } from "./fog";
import { createRaysShader } from "./rays";
import { createAuroraShader } from "./aurora";
import { createUnderwaterShader } from "./underwater";
import { createDistortion, DISTORTIONS } from "./distortion";
import { WeatherHailField } from "./hail";
import { LightningField, type LightningStrike } from "./lightning";
import { Root, useVisibleArea } from "./view";
import {
  WEATHER_PARTICLE_EFFECTS,
  WeatherParticleField,
  isWeatherParticleEffect,
  toColorNumber,
  type WeatherParticleEffect,
} from "./particles";

export { WEATHER_PARTICLE_EFFECTS, WeatherParticleField };
export type { WeatherParticleEffect, LightningStrike };
export { WeatherHailField };
export * from "./ground";
export * from "./cycle";

/** The effects drawn by a shader on a mesh */
const SHADER_EFFECTS = new Set(["snow", "fog", "cloud", "rays"]);

/** The other effects than the shaders and the particles. `clear` draws nothing. */
const OTHER_EFFECTS = ["clear", "rain", "hail", "aurora", "underwater", "heat"];

const SUPPORTED_EFFECTS = [...OTHER_EFFECTS, ...SHADER_EFFECTS, ...WEATHER_PARTICLE_EFFECTS].join(", ");

/** An effect on the screen. During a transition, the last effect fades out while the new one fades in. */
type WeatherLayer = {
  id: number;
  effect: string;
  preset: unknown;
  /** The props, read at each tick. They stay as they are once the effect is replaced. */
  values: Record<string, any>;
  /** The time of the gusts, added to the time of the fog and the clouds */
  gust: number;
  alpha: any;
};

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

type RainStreaks = { count: number; length: [number, number]; width: [number, number]; alpha: [number, number] };

/** The drops of each layer of rain, from the closest one. */
const RAIN_STREAKS: RainStreaks[] = [
  { count: 34, length: [70, 120], width: [1.8, 2.6], alpha: [0.4, 0.7] },
  { count: 90, length: [42, 74], width: [1.2, 1.8], alpha: [0.35, 0.62] },
  { count: 190, length: [20, 40], width: [0.8, 1.2], alpha: [0.3, 0.55] },
];
const RAIN_TILE = 512;

/** A tile of vertical drops: the layer turns it to follow the wind. A dark side makes the drops visible on a clear ground. */
function createRainTexture(layer: number): Texture {
  if (rainTextures.has(layer)) return rainTextures.get(layer)!;
  if (typeof document === "undefined") return Texture.WHITE;

  const streaks = RAIN_STREAKS[layer];
  const random = seededRandom(11 + layer * 18);
  const between = ([min, max]: [number, number]) => min + random() * (max - min);
  const canvas = document.createElement("canvas");
  canvas.width = RAIN_TILE;
  canvas.height = RAIN_TILE;
  const context = canvas.getContext("2d");
  if (!context) return Texture.WHITE;
  context.lineCap = "round";

  const line = (x: number, y: number, length: number, width: number, color: string, alpha: number) => {
    const gradient = context.createLinearGradient(x, y, x, y + length);
    gradient.addColorStop(0, `rgba(${color},0)`);
    gradient.addColorStop(0.75, `rgba(${color},${alpha})`);
    gradient.addColorStop(1, `rgba(${color},${alpha * 0.6})`);
    context.strokeStyle = gradient;
    context.lineWidth = width;
    context.beginPath();
    context.moveTo(x, y);
    context.lineTo(x, y + length);
    context.stroke();
  };

  for (let i = 0; i < streaks.count; i++) {
    const x = 4 + random() * (RAIN_TILE - 8);
    const top = random() * RAIN_TILE;
    const length = between(streaks.length);
    const width = between(streaks.width);
    const alpha = between(streaks.alpha);
    // A drop cut by the bottom of the tile goes on at its top
    for (const y of [top, top - RAIN_TILE]) {
      line(x + width * 0.75, y, length, width, "28,46,82", alpha * 0.6);
      line(x, y, length, width, "228,240,255", alpha);
    }
  }

  const texture = Texture.from(canvas);
  rainTextures.set(layer, texture);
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
      const fall = 7.2 + speed * 4.8;
      const drift = windDirection * windStrength * 7;

      this.width = width;
      this.height = height;
      this.alpha = Math.min(1, (topDown ? this.topDownAlpha : this.sideAlpha) * (0.62 + 0.26 * intensity));
      this.tileScale.set(tileScale.x, tileScale.y);
      this.offsetX += drift * fallScale * delta;
      this.offsetY += fall * fallScale * delta;
      this.turnTo(Math.atan2(-drift, fall), width, height);
    }));
  }

  /**
   * Turns the drops along their way. The pattern turns around its offset: another offset of the same pattern, close to the
   * center of the view, is taken so the drops do not jump when the wind changes.
   */
  private turnTo(angle: number, width: number, height: number) {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const tileWidth = RAIN_TILE * this.tileScale.x;
    const tileHeight = RAIN_TILE * this.tileScale.y;
    const x = this.offsetX - width / 2;
    const y = this.offsetY - height / 2;
    const columns = Math.round((x * cos + y * sin) / tileWidth) * tileWidth;
    const rows = Math.round((y * cos - x * sin) / tileHeight) * tileHeight;
    this.offsetX -= columns * cos - rows * sin;
    this.offsetY -= columns * sin + rows * cos;
    this.tileRotation = angle;
    this.tilePosition.set(this.offsetX, this.offsetY);
  }

  async onDestroy(parent: any, afterDestroy: any) {
    this.tickLifecycle.end();
    await super.onDestroy(parent, afterDestroy);
  }
}

registerComponent("RainTextureLayer", RainTextureLayer);

const RainLayer = (props: any) => createComponent("RainTextureLayer", props);

/** A size given to a container resizes its content like a picture: these layers fill the view by themselves. */
const withoutSize = ({ width: _width, height: _height, ...props }: any) => props;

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
    super.onUpdate(withoutSize(props));
    if (props.width !== undefined) this.widthInput = props.width;
    if (props.height !== undefined) this.heightInput = props.height;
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
      const alpha = Math.min(0.8, 0.62 * fade);

      // The shade of the ring, for the clear grounds
      g.ellipse(x, y + 1, spread, splash.radius * (0.18 + phase * 0.16))
        .stroke({ color: 0x1f3557, alpha: alpha * 0.7, width: 1.6 });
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
  private field?: WeatherParticleField | WeatherHailField;
  private inputs: Record<string, any> = {};

  onUpdate(props: any) {
    super.onUpdate(withoutSize(props));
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
    this.field = element.props.effect === "hail" ? new WeatherHailField() : new WeatherParticleField(element.props.effect);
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

/** Only functions: the engine reads the signals it finds in the props of an element. */
type Storm = {
  values: () => Record<string, any>;
  view: () => { width: number; height: number; x: number; y: number };
  setLight: (light: number) => void;
  strike: (strike: LightningStrike) => void;
};

const prefersLessMotion = () =>
  typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches === true;

class WeatherLightningLayer extends DisplayObject(PixiContainer) {
  private tickLifecycle = new TickLifecycle();

  async onMount(element: any, index?: number) {
    const generation = this.tickLifecycle.begin();
    await super.onMount(element, index);
    if (this.destroyed || !this.tickLifecycle.isCurrent(generation)) return;
    const storm: Storm = element.props.storm;
    const field = new LightningField();
    this.addChild(field);
    this.tickLifecycle.subscribe(element.props.context?.tick?.observable?.subscribe(({ value }: any) => {
      const values = storm.values();
      field.update(value?.deltaTime ?? 16.67, {
        ...storm.view(),
        rate: Math.max(0, Number(values.lightning) || 0),
        flash: Number(values.lightningFlash) || 0,
        color: toColorNumber(values.lightningColor),
        soft: prefersLessMotion(),
        onStrike: storm.strike,
      });
      storm.setLight(field.light);
    }));
  }

  async onDestroy(parent: any, afterDestroy: any) {
    this.tickLifecycle.end();
    await super.onDestroy(parent, afterDestroy);
  }
}

registerComponent("WeatherLightningLayer", WeatherLightningLayer);

const Lightning = (props: any) => createComponent("WeatherLightningLayer", props);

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
  ashfall: { effect: "ash", speed: 0.45, windDirection: 0.4, windStrength: 0.3, density: 150, maxDrops: 260 },
} as const;

export const AUTUMN_PRESETS = {
  autumnLeaves: { effect: "leaves", speed: 0.45, windDirection: 0.4, windStrength: 0.25, density: 90, maxDrops: 90 },
  autumnGust: { effect: "leaves", speed: 0.9, windDirection: 1, windStrength: 0.8, density: 200, maxDrops: 240 },
  sakuraPetals: { effect: "petals", speed: 0.4, windDirection: 0.5, windStrength: 0.3, density: 110, maxDrops: 170 },
  sakuraStorm: { effect: "petals", speed: 0.85, windDirection: 1, windStrength: 0.75, density: 260, maxDrops: 380 },
} as const;

export const AMBIENT_PRESETS = {
  summerFireflies: { effect: "fireflies", speed: 0.4, windDirection: 0, windStrength: 0, density: 110, maxDrops: 60 },
  swampFireflies: { effect: "fireflies", speed: 0.3, windDirection: 0, windStrength: 0, density: 200, maxDrops: 110, colors: ["#b8ff7a", "#7affc8", "#e8ff8a"] },
  forestSpores: { effect: "spores", speed: 0.4, windDirection: 0.2, windStrength: 0.1, density: 120, maxDrops: 160 },
  enchantedSpores: { effect: "spores", speed: 0.5, windDirection: 0, windStrength: 0, density: 200, maxDrops: 260, colors: ["#ffd6ff", "#c9a6ff", "#8fd3ff"] },
} as const;

export const DESERT_PRESETS = {
  dustWind: { effect: "sand", speed: 0.4, windDirection: 1, windStrength: 0.3, density: 80, maxDrops: 260, haze: 0.5 },
  sandstorm: { effect: "sand", speed: 1, windDirection: 1, windStrength: 0.9, density: 320, maxDrops: 900, haze: 1.6 },
} as const;

export const STORM_PRESETS = {
  thunderstorm: { effect: "rain", speed: 1.2, windDirection: 0.6, windStrength: 0.65, density: 290, maxDrops: 150, lightning: 9, gusts: 0.5, ambience: 0.75 },
  distantStorm: { effect: "rain", speed: 0.5, windDirection: 0.2, windStrength: 0.25, density: 130, maxDrops: 100, lightning: 5, lightningFlash: 0.4, ambience: 0.5 },
  dryLightning: { effect: "clear", lightning: 8, ambience: 0.6, ambienceColor: "#77709c" },
  hailShower: { effect: "hail", speed: 0.5, windDirection: 0.3, windStrength: 0.2, density: 110, maxDrops: 240 },
  hailstorm: { effect: "hail", speed: 1, windDirection: 0.7, windStrength: 0.6, density: 280, maxDrops: 420, lightning: 6, ambience: 0.6 },
} as const;

export const AURORA_PRESETS = {
  northernLights: { effect: "aurora", speed: 0.5, height: 1, sunIntensity: 0.8, ambience: 0.85 },
  violetAurora: { effect: "aurora", speed: 0.7, height: 1, sunIntensity: 0.85, ambience: 0.85, colors: ["#5ad1ff", "#c44bff"] },
} as const;

export const UNDERWATER_PRESETS = {
  lagoon: { effect: "underwater", speed: 0.5, density: 60, maxDrops: 80, haze: 1, sunIntensity: 0.85 },
  deepSea: { effect: "underwater", speed: 0.3, density: 90, maxDrops: 110, haze: 1.7, sunIntensity: 0.35, colors: ["#06305e"] },
} as const;

export const HEAT_PRESETS = {
  desertHeat: { effect: "heat", speed: 0.5, density: 110 },
  lavaHeat: { effect: "heat", speed: 0.9, density: 200, ambience: 0.5, ambienceColor: "#ff9a66" },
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
  storm: STORM_PRESETS,
  aurora: AURORA_PRESETS,
  underwater: UNDERWATER_PRESETS,
  heat: HEAT_PRESETS,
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

/** The props given by all the presets, for a preset which changes. */
const PRESET_KEYS = [
  ...new Set(Object.values(WEATHER_PRESETS).flatMap((group) => Object.values(group).flatMap((preset) => Object.keys(preset)))),
];

/** A preset by its name, or the props themselves. */
export function resolveWeatherPreset(preset: unknown): Record<string, any> {
  if (typeof preset !== "string") return (preset as Record<string, any>) ?? {};
  const values = getWeatherPreset(preset);
  if (!values) throw new Error(`Unknown weather preset: ${preset}`);
  return values;
}

/**
 * Applies `preset` values under the explicitly passed props,
 * so `<Weather preset="autumnGust" windDirection={-1} />` only overrides the wind.
 * With a signal or a function, the weather follows the preset.
 */
function applyWeatherPreset(options: any) {
  if (!options || typeof options !== "object") return options;
  const { onLightning, ...props } = options;
  // A listener is not a reactive value: it is given by a function, not called to be read
  if (onLightning) props.onLightning = () => onLightning;
  if (!("preset" in props)) return props;

  const { preset } = props;
  if (typeof preset !== "function") return { ...resolveWeatherPreset(preset), ...props };

  let known = resolveWeatherPreset(preset());
  const read = (key: string) => () => {
    const next = preset();
    // A wrong name must not stop the game while it runs: the last weather stays
    known = typeof next === "string" ? getWeatherPreset(next) ?? known : next ?? {};
    return resolveValue(known[key]);
  };
  const values = Object.fromEntries([...PRESET_KEYS, ...Object.keys(known)].map((key) => [key, read(key)]));
  return { ...values, ...props };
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
    gusts: 0,  // Force added to the wind by the gusts (0 = steady wind)
    ambience: 0,  // How much the light of the effect colors the scene (0 = not at all)
    ambienceColor: undefined,  // Light color (default: the one of the effect)
    transition: 0,  // Milliseconds to go from one effect, or one preset, to another
    preset: undefined,
    lightning: 0,  // Mean number of strikes in a minute (0 = none)
    lightningFlash: 0.7,  // Light of the strikes on the scene (0 = only the bolts)
    lightningColor: "#cfdcff",
    onLightning: undefined,  // Called at each strike
  });

  const area = useVisibleArea();
  const { width: viewWidth, height: viewHeight, x: originX, y: originY } = area;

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

  const isKnownEffect = (effect: string) =>
    OTHER_EFFECTS.includes(effect) || SHADER_EFFECTS.has(effect) || isWeatherParticleEffect(effect);

  if (!isKnownEffect(props.effect())) {
    throw new Error(
      `Unknown weather effect: ${props.effect()}. Supported: ${SUPPORTED_EFFECTS}`
    );
  }

  let time = Math.random() * 100;
  let lastLayerId = 0;

  const readValues = (gust: number) => {
    const values: Record<string, any> = {};
    for (const key in props) values[key] = props[key as keyof typeof props]();
    const wind = addGust(Number(values.windDirection) || 0, Number(values.windStrength) || 0, gust);
    values.windDirection = wind.direction;
    values.windStrength = wind.strength;
    return values;
  };
  const readGust = () => Math.max(0, Number(props.gusts()) || 0) * gustAt(time);

  const createLayer = (effect: string, alpha: number): WeatherLayer => {
    const gust = readGust();
    return { id: ++lastLayerId, effect, preset: props.preset(), values: readValues(gust), gust, alpha: signal(alpha) };
  };

  let current = createLayer(props.effect(), 1);
  const layers = new Map([[current.id, current]]);
  const layerIds = signal([current.id]);

  const readLight = () => ambienceLight(current.effect, props.ambience(), props.ambienceColor());
  let light = readLight();
  const lightTint = signal(toTint(light));

  let stormLight = 0;
  const storm: Storm = {
    values: () => current.values,
    view: () => ({ width: viewWidth(), height: viewHeight(), x: originX(), y: originY() }),
    setLight: (value) => {
      stormLight = value;
    },
    strike: (strike) => {
      const listener: any = props.onLightning();
      if (typeof listener === "function") listener(strike);
    },
  };
  /** The lightning is only drawn for the weathers which have some */
  const storms = signal<number[]>([]);

  /** Shows the effect asked by the props, and moves the transition forward. */
  const updateLayers = (deltaTime: number) => {
    const duration = Math.max(0, Number(props.transition()) || 0);
    const step = duration > 0 ? Math.min(deltaTime / duration, 1) : 1;
    const effect = props.effect();
    let changed = false;

    // Two presets of the same effect can be very different: they need a transition too
    const isOther = effect !== current.effect || (duration > 0 && props.preset() !== current.preset);
    if (isOther && isKnownEffect(effect)) {
      current = createLayer(effect, duration > 0 ? 0 : 1);
      layers.set(current.id, current);
      changed = true;
    } else {
      current.gust = readGust();
      current.values = readValues(current.gust);
    }

    for (const layer of layers.values()) {
      const alpha = Math.min(Math.max(layer.alpha() + (layer === current ? step : -step), 0), 1);
      if (alpha !== layer.alpha()) layer.alpha.set(alpha);
      if (alpha === 0 && layer !== current) {
        layers.delete(layer.id);
        changed = true;
      }
    }
    if (changed) layerIds.set([...layers.keys()]);

    // The light follows the transition: it goes to its new color as fast as the new effect appears
    const target = readLight();
    const remaining = 1 - current.alpha() + step;
    const progress = remaining > step ? step / remaining : 1;
    light = light.map((channel, index) => channel + (target[index] - channel) * progress);
    // A strike lights up what the ambience darkens
    const tint = toTint(light.map((channel) => channel + (1 - channel) * stormLight));
    if (tint !== lightTint()) lightTint.set(tint);
  };

  tick(({ deltaTime }) => {
    time += deltaTime / 1000;
    updateLayers(deltaTime);

    if (Number(current.values.lightning) > 0 && storms().length === 0) storms.set([1]);

    // Keep the weather layer on the visible area when placed inside a Viewport
    area.update();
  });

  const createParticles = (layer: WeatherLayer, particles = layer.effect, colors = () => layer.values.colors) =>
    h(Container, {},
      h(WeatherParticles, {
        effect: particles,
        width: viewWidth,
        height: viewHeight,
        cameraX: originX,
        cameraY: originY,
        speed: () => layer.values.speed,
        windDirection: () => layer.values.windDirection,
        windStrength: () => layer.values.windStrength,
        density: () => layer.values.density,
        maxDrops: () => layer.values.maxDrops,
        colors,
        particleSize: () => layer.values.particleSize,
        haze: () => layer.values.haze,
      })
    );

  const createRain = (layer: WeatherLayer) =>
    h(Container, {},
      h(RainLayer, {
        texture: createRainTexture(0),
        width: viewWidth,
        height: viewHeight,
        speed: () => layer.values.speed,
        windDirection: () => layer.values.windDirection,
        windStrength: () => layer.values.windStrength,
        density: () => layer.values.density,
        maxDrops: () => layer.values.maxDrops,
        topDown: () => layer.values.topDown,
        fallScale: 1.08,
        topDownTileScale: { x: 1, y: 1 },
        sideTileScale: { x: 1.1, y: 1.1 },
        topDownAlpha: 1,
        sideAlpha: 0.95,
        startX: 0,
        startY: 0,
      }),
      h(RainLayer, {
        texture: createRainTexture(1),
        width: viewWidth,
        height: viewHeight,
        speed: () => layer.values.speed,
        windDirection: () => layer.values.windDirection,
        windStrength: () => layer.values.windStrength,
        density: () => layer.values.density,
        maxDrops: () => layer.values.maxDrops,
        topDown: () => layer.values.topDown,
        fallScale: 0.82,
        topDownTileScale: { x: 1, y: 1 },
        sideTileScale: { x: 1.1, y: 1.1 },
        topDownAlpha: 0.9,
        sideAlpha: 0.85,
        startX: 53,
        startY: 37,
      }),
      h(RainLayer, {
        texture: createRainTexture(2),
        width: viewWidth,
        height: viewHeight,
        speed: () => layer.values.speed,
        windDirection: () => layer.values.windDirection,
        windStrength: () => layer.values.windStrength,
        density: () => layer.values.density,
        maxDrops: () => layer.values.maxDrops,
        topDown: () => layer.values.topDown,
        fallScale: 0.64,
        topDownTileScale: { x: 1, y: 1 },
        sideTileScale: { x: 1.1, y: 1.1 },
        topDownAlpha: 0.75,
        sideAlpha: 0.7,
        startX: 101,
        startY: 73,
      }),
      h(RainImpacts, {
        width: viewWidth,
        height: viewHeight,
        speed: () => layer.values.speed,
        density: () => layer.values.density,
        maxDrops: () => layer.values.maxDrops,
        topDown: () => layer.values.topDown,
        windDirection: () => layer.values.windDirection,
        windStrength: () => layer.values.windStrength,
      })
    );

  const ShaderLayer = ({ layer }: { layer: WeatherLayer }) => {
    const speedSignal = () => layer.values.speed;
    const windDirectionSignal = () => layer.values.windDirection;
    const windStrengthSignal = () => layer.values.windStrength;
    const densitySignal = () => layer.values.density;
    const maxDropsSignal = () => layer.values.maxDrops;
    const heightSignal = () => layer.values.height;
    const scaleSignal = () => layer.values.scale;
    const fogOpacitySignal = () => layer.values.fogOpacity;
    const fogSoftnessSignal = () => layer.values.fogSoftness;
    const shadowIntensitySignal = () => layer.values.shadowIntensity;
    const shadowSoftnessSignal = () => layer.values.shadowSoftness;
    const cloudOpacitySignal = () => layer.values.cloudOpacity;
    const cloudAltitudeSignal = () => layer.values.cloudAltitude;
    const sunIntensitySignal = () => layer.values.sunIntensity;
    const sunAngleSignal = () => layer.values.sunAngle;
    const raySpreadSignal = () => layer.values.raySpread;
    const rayTwinkleSignal = () => layer.values.rayTwinkle;
    const rayTwinkleSpeedSignal = () => layer.values.rayTwinkleSpeed;
    const rayColorSignal = () => layer.values.rayColor;
    const rayFanSignal = () => layer.values.rayFan;
    const rayLengthSignal = () => layer.values.rayLength;
    const rayDustSignal = () => layer.values.rayDust;
    const resolutionSignal = () => layer.values.resolution ?? [viewWidth(), viewHeight()];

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
          uTravel: { value: [0, 0], type: "vec2<f32>" },
          uWindForce: { value: 0, type: "f32" },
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
          `Unknown weather effect: ${effect}. Supported: ${SUPPORTED_EFFECTS}`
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

    const shaderEffect = layer.effect;
    const { uniformGroup, shader } = createEffectShader(shaderEffect);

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
    let travel = [0, timeAccumulator];
    let prevSpeed = speedSignal();
    let prevDensity = densitySignal();
    let prevMaxDrops = maxDropsSignal();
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
      // Always update time (required for animation)
      timeAccumulator += deltaTime / 600;
      // The fog and the clouds have no wind: the gusts push them forward
      if (shaderEffect === 'fog' || shaderEffect === 'cloud') timeAccumulator += (deltaTime / 600) * layer.gust * 2;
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

      if (shaderEffect === 'snow') {
        const wind = windDirectionSignal() * windStrengthSignal();
        travel = [
          travel[0] + (deltaTime / 600) * wind,
          travel[1] + (deltaTime / 600) * (speedSignal() * 0.9 + 0.15),
        ];
        uniformGroup.uniforms.uTravel = travel;
        uniformGroup.uniforms.uWindForce = wind;
      }

      if (shaderEffect === 'snow') {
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
      blendMode: shaderEffect === 'rays' && !("blendMode" in meshProps) ? "add" : "inherit",
      geometry,
      shader,
      width: viewWidth,
      height: viewHeight,
    });
  };

  /** A mesh on the view, with a shader whose uniforms are all read at each tick. */
  const ViewShader = ({ layer, program, read, blendMode }: {
    layer: WeatherLayer;
    program: GlProgram;
    read: () => Record<string, [string, any]>;
    blendMode?: string;
  }) => {
    let time = Math.random() * 40;
    const uniforms = (): Record<string, [string, any]> => ({
      uTime: ["f32", time],
      uViewSize: ["vec2<f32>", normalizeResolutionValue(layer.values.resolution ?? [viewWidth(), viewHeight()])],
      ...read(),
    });
    const group = new UniformGroup(
      Object.fromEntries(Object.entries(uniforms()).map(([name, [type, value]]) => [name, { type, value }])) as any
    );
    tick(({ deltaTime }) => {
      time += deltaTime / 1000;
      const values = uniforms();
      for (const name in values) (group.uniforms as any)[name] = values[name][1];
    });
    return h(Mesh, {
      blendMode: blendMode && !("blendMode" in meshProps) ? blendMode : "inherit",
      geometry: new Geometry({
        attributes: { aPosition: [0, 0, 1, 0, 1, 1, 0, 1], aUV: [0, 0, 1, 0, 1, 1, 0, 1] },
        indexBuffer: [0, 1, 2, 0, 2, 3],
      }),
      shader: new Shader({ glProgram: program, resources: { uniforms: group } }),
      width: viewWidth,
      height: viewHeight,
    } as any);
  };

  /** Moves the image of the scene around the weather, as long as the layer is on the screen. */
  const SceneDistortion = ({ layer, strength }: { layer: WeatherLayer; strength: () => number }) => {
    const distortion = createDistortion(DISTORTIONS[layer.effect]);
    tick(({ deltaTime }) => {
      distortion.attach(area.scene());
      const speed = Math.max(0, Number(layer.values.speed) || 0) * 2;
      distortion.update((Math.min(deltaTime, 100) / 1000) * speed, layer.alpha() * strength());
    });
    mount(() => () => {
      distortion.detach();
      distortion.filter.destroy();
    });
    return h(Container);
  };

  const createAurora = (layer: WeatherLayer) =>
    h(ViewShader, {
      layer,
      program: createAuroraShader(),
      blendMode: "add",
      read: () => {
        const [low = "#46ffb0", high = "#8a5cff"] = layer.values.colors ?? [];
        return {
          uSpeed: ["f32", Number(layer.values.speed) || 0],
          uIntensity: ["f32", normalizeSunIntensityValue(layer.values.sunIntensity)],
          uHeight: ["f32", normalizeHeightValue(layer.values.height)],
          uLowColor: ["vec3<f32>", colorToVec3(low)],
          uHighColor: ["vec3<f32>", colorToVec3(high)],
        };
      },
    });

  const createUnderwater = (layer: WeatherLayer) =>
    h(Container, {},
      h(SceneDistortion, { layer, strength: () => 1 }),
      h(ViewShader, {
        layer,
        program: createUnderwaterShader(),
        read: () => ({
          uSpeed: ["f32", Number(layer.values.speed) || 0],
          uViewportOrigin: ["vec2<f32>", [originX(), originY()]],
          uCaustics: ["f32", normalizeSunIntensityValue(layer.values.sunIntensity)],
          uHaze: ["f32", Math.max(0, Number(layer.values.haze) || 0)],
          uWaterColor: ["vec3<f32>", colorToVec3(layer.values.colors?.[0] ?? "#0d5f96")],
        }),
      }),
      // `colors` is the color of the water: the bubbles keep their own
      createParticles(layer, "bubbles", () => undefined)
    );

  const createRenderer = (layer: WeatherLayer): any => {
    if (SHADER_EFFECTS.has(layer.effect)) return h(ShaderLayer, { layer });
    switch (layer.effect) {
      case "clear":
        return h(Container);
      case "rain":
        return createRain(layer);
      case "aurora":
        return createAurora(layer);
      case "underwater":
        return createUnderwater(layer);
      case "heat":
        return h(SceneDistortion, {
          layer,
          strength: () => Math.min(Math.max((Number(layer.values.density) || 0) / 120, 0), 3),
        });
      default:
        return createParticles(layer);
    }
  };

  const { width: _width, ...layerProps } = meshProps;
  const ambienceProps: any = {
    texture: Texture.WHITE,
    width: viewWidth,
    height: viewHeight,
    blendMode: "multiply",
    tint: lightTint,
    visible: computed(() => lightTint() !== 0xffffff),
  };
  return h(
    Root,
    {
      ...layerProps,
      x: originX,
      y: originY,
    },
    h(Sprite, ambienceProps),
    loop(
      layerIds,
      (id: number): any => {
        const layer = layers.get(id)!;
        return h(Container, { alpha: layer.alpha }, createRenderer(layer));
      },
      { track: (id: number) => id }
    ) as any,
    loop(storms, () => h(Lightning, { storm }) as any, { track: (id: number) => id }) as any
  );
};

export const Weather = WeatherEffect;
