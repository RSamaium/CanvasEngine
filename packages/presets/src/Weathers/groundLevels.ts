import { signal, tick } from "canvasengine";

type ReactiveValue<T> = T | (() => T);

export interface GroundLevelsOptions {
  /** The effect of the weather above the ground. */
  effect?: ReactiveValue<string>;
  /** Strength of the weather: `2` fills the ground twice as fast. Default: `1` */
  intensity?: ReactiveValue<number>;
  /** Seconds of rain or snow to fill the ground. Default: `30` */
  fillTime?: ReactiveValue<number>;
  /** Seconds for the ground to dry, or for the snow to melt. Default: `60` */
  dryTime?: ReactiveValue<number>;
  /** The most snow on the ground, from 0 (never white) to 1 (all covered). Default: `1` */
  maxSnow?: ReactiveValue<number>;
  /** The most water on the ground, from 0 (always dry) to 1. The puddles appear above 0.3. Default: `1` */
  maxWetness?: ReactiveValue<number>;
  /** Water and snow at the start, from 0 to 1. Default: `0` */
  wetness?: number;
  snow?: number;
}

export interface GroundState {
  wetness: number;
  snow: number;
}

/** What each effect brings, for one `fillTime`. */
const FALLS: Record<string, Partial<GroundState>> = {
  rain: { wetness: 1 },
  snow: { snow: 1 },
  hail: { wetness: 0.3, snow: 0.35 },
};
/** Hail does not cover the ground. */
const SNOW_LIMIT: Record<string, number> = { snow: 1, hail: 0.3 };
/** Heat and sand dry the ground faster. */
const DRYNESS: Record<string, number> = { heat: 3, sand: 1.5, embers: 2, rays: 1.5, fog: 0.4 };

const clamp01 = (value: number) => Math.min(Math.max(value, 0), 1);
const limit = (value: unknown) => clamp01(Number(value ?? 1) || 0);
const positive = (value: unknown, fallback: number) => (Number(value) > 0 ? Number(value) : fallback);

/** Moves the water and the snow of the ground forward by some seconds. The snow which melts leaves water. */
export function stepGround(
  state: GroundState,
  seconds: number,
  { effect = "clear", intensity = 1, fillTime = 30, dryTime = 60, maxSnow = 1, maxWetness = 1 }: {
    effect?: string;
    intensity?: number;
    fillTime?: number;
    dryTime?: number;
    maxSnow?: number;
    maxWetness?: number;
  } = {}
): GroundState {
  const fill = (seconds / positive(fillTime, 30)) * Math.max(0, intensity);
  const dry = seconds / positive(dryTime, 60);
  const falls = FALLS[effect] ?? {};
  let { wetness, snow } = state;

  const snowLimit = Math.min(SNOW_LIMIT[effect] ?? 1, limit(maxSnow));
  const waterLimit = limit(maxWetness);
  const snowing = falls.snow !== undefined && snow < snowLimit;
  if (snowing) {
    snow = Math.min(snow + falls.snow! * fill, snowLimit);
  } else if (effect !== "snow" || snow > snowLimit) {
    // The rain melts the snow faster
    const melt = Math.min(snow, dry * (effect === "rain" ? 3 : DRYNESS[effect] ?? 1));
    snow -= melt;
    wetness += melt * 0.8;
  }

  if (falls.wetness !== undefined) wetness += falls.wetness * fill;
  // Water does not dry under the snow which melts
  else if (snow <= 0) wetness -= dry * (DRYNESS[effect] ?? 1);
  // Under a limit made lower, the ground dries: the water does not disappear at once
  if (wetness > waterLimit) wetness = Math.max(waterLimit, Math.min(wetness, state.wetness - dry));
  return { wetness: clamp01(wetness), snow: clamp01(snow) };
}

const read = <T>(value: ReactiveValue<T> | undefined): T | undefined =>
  typeof value === "function" ? (value as () => T)() : value;

/**
 * The water and the snow on the ground, which follow the weather. Give the result to `WeatherGround`, and use it for the game:
 * slower steps in the snow, a fire which goes out...
 * Must be called during the setup of a component. Use `createGroundLevels()` to move it forward by yourself.
 *
 * @example
 * const ground = useGroundLevels({ effect: weather, fillTime: 20 })
 * const surface = computed(() => ground.snow() > 0.5 ? 'snow' : 'ground')
 */
export function useGroundLevels(options: GroundLevelsOptions = {}): GroundLevels {
  const levels = createGroundLevels(options);
  tick(({ deltaTime }) => levels.advance(Math.min(deltaTime ?? 16.67, 100)));
  return levels;
}

export function createGroundLevels(options: GroundLevelsOptions = {}) {
  const wetness = signal(Math.min(clamp01(options.wetness ?? 0), limit(read(options.maxWetness))));
  const snow = signal(Math.min(clamp01(options.snow ?? 0), limit(read(options.maxSnow))));
  return {
    wetness,
    snow,
    advance(deltaMs: number) {
      const next = stepGround({ wetness: wetness(), snow: snow() }, Math.max(0, deltaMs) / 1000, {
        effect: read(options.effect),
        intensity: read(options.intensity),
        fillTime: read(options.fillTime),
        dryTime: read(options.dryTime),
        maxSnow: read(options.maxSnow),
        maxWetness: read(options.maxWetness),
      });
      if (next.wetness !== wetness()) wetness.set(next.wetness);
      if (next.snow !== snow()) snow.set(next.snow);
    },
  };
}

export type GroundLevels = ReturnType<typeof createGroundLevels>;
