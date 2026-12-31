import { computed, h, signal, tick } from "canvasengine";
import { Weather, resolveWeatherPreset } from "./index";

export interface WeatherCycleState {
  /** Name of a preset of `Weather`, or its props. Default: a clear sky */
  weather?: string | Record<string, any>;
  /** Seconds in this state: a number, or the shortest and the longest time. Default: `[60, 180]` */
  duration?: number | [number, number];
  /** The states which can follow, with their chances. Default: all the others, with the same chance */
  next?: Record<string, number> | string[] | string;
}

export type WeatherCycleStates = Record<string, WeatherCycleState>;

export interface WeatherCycleOptions {
  states?: WeatherCycleStates;
  /** Default: the first state */
  start?: string;
  /** `2` makes the time go twice as fast. Default: `1` */
  speed?: number;
  paused?: boolean;
  /** Gives the numbers from 0 to 1, for a cycle which is always the same. Default: `Math.random` */
  random?: () => number;
  onChange?: (state: string, previous: string) => void;
}

/** A season with rain and storms. */
export const TEMPERATE_CYCLE: WeatherCycleStates = {
  clear: { duration: [90, 240], next: { cloudy: 4, mist: 1 } },
  cloudy: { weather: "naturalClouds", duration: [45, 120], next: { clear: 2, lightRain: 3 } },
  mist: { weather: "rpgMorningMist", duration: [60, 120], next: { clear: 3, cloudy: 1 } },
  lightRain: { weather: "lightRain", duration: [40, 100], next: { rain: 3, cloudy: 1, clear: 1 } },
  rain: { weather: "steadyRain", duration: [60, 150], next: { storm: 2, lightRain: 3 } },
  storm: { weather: "thunderstorm", duration: [45, 100], next: { rain: 3, lightRain: 1 } },
};

/** A cold season. */
export const WINTER_CYCLE: WeatherCycleStates = {
  clear: { duration: [60, 180], next: { lightSnow: 3, mist: 1 } },
  mist: { weather: "rpgForestFog", duration: [45, 100], next: { clear: 1, lightSnow: 2 } },
  lightSnow: { weather: "lightSnow", duration: [50, 120], next: { snow: 3, clear: 2 } },
  snow: { weather: "winterSnow", duration: [70, 160], next: { blizzard: 1, lightSnow: 3 } },
  blizzard: { weather: "blizzardSnow", duration: [40, 90], next: { snow: 1 } },
};

const CLEAR = { effect: "clear" };

/** Picks a name, following the chances of each one. */
export function pickNext(current: string, states: WeatherCycleStates, random: () => number): string {
  const { next } = states[current];
  const names = typeof next === "string" ? [next] : next ?? Object.keys(states).filter((name) => name !== current);
  const chances: [string, number][] = Array.isArray(names) ? names.map((name) => [name, 1]) : Object.entries(names);
  const total = chances.reduce((sum, [, chance]) => sum + Math.max(0, chance), 0);
  if (total <= 0) return current;
  let left = random() * total;
  for (const [name, chance] of chances) {
    left -= Math.max(0, chance);
    if (left < 0) return name;
  }
  return chances[chances.length - 1][0];
}

/**
 * A weather which changes by itself, from one state to another.
 * Call `advance(deltaMs)` at each frame, or use `useWeatherCycle()` in a component.
 *
 * @example
 * const cycle = createWeatherCycle({ states: TEMPERATE_CYCLE })
 * cycle.state()          // "clear"
 * cycle.setState('storm') // at once, then the cycle goes on
 */
export function createWeatherCycle(options: WeatherCycleOptions = {}) {
  const states = options.states ?? TEMPERATE_CYCLE;
  const random = options.random ?? Math.random;
  const names = Object.keys(states);
  if (!names.length) throw new Error("A weather cycle needs at least one state");

  const check = (name: string) => {
    if (!states[name]) throw new Error(`Unknown weather state: ${name}. States: ${names.join(", ")}`);
    return name;
  };
  // A mistake is told at the start, not after an hour of game
  for (const [name, { next, weather }] of Object.entries(states)) {
    resolveWeatherPreset(weather);
    const followers = typeof next === "string" ? [next] : Array.isArray(next) ? next : Object.keys(next ?? {});
    for (const follower of followers) {
      if (!states[follower]) throw new Error(`Unknown weather state: ${follower}, after ${name}. States: ${names.join(", ")}`);
    }
  }

  const drawDuration = (name: string) => {
    const duration = states[name].duration ?? [60, 180];
    const [min, max] = Array.isArray(duration) ? duration : [duration, duration];
    return Math.max(0.1, min + random() * (max - min));
  };

  const start = check(options.start ?? names[0]);
  const state = signal(start);
  const upcoming = signal(pickNext(start, states, random));
  const speed = signal(options.speed ?? 1);
  const paused = signal(options.paused ?? false);
  let remaining = drawDuration(start);

  const setState = (name: string) => {
    const previous = state();
    check(name);
    remaining = drawDuration(name);
    upcoming.set(pickNext(name, states, random));
    if (name === previous) return;
    state.set(name);
    options.onChange?.(name, previous);
  };

  const weatherOf = (name: string) => states[name].weather ?? CLEAR;

  return {
    state,
    /** The state which will follow: to announce the rain, for example. */
    next: upcoming,
    /** The `preset` of `Weather`: a name, or props. */
    weather: () => weatherOf(state()),
    /** The effect of the weather, for `WeatherGround`. */
    effect: computed(() => (resolveWeatherPreset(weatherOf(state())).effect as string) ?? "rain"),
    /** Seconds before the next state. */
    remaining: () => remaining,
    speed,
    paused,
    advance(deltaMs: number) {
      if (paused() || !(deltaMs > 0)) return;
      remaining -= (deltaMs / 1000) * Math.max(0, speed());
      if (remaining <= 0) setState(upcoming());
    },
    setState,
    setSpeed: (value: number) => speed.set(Math.max(0, value)),
    pause: () => paused.set(true),
    resume: () => paused.set(false),
  };
}

export type WeatherCycleControl = ReturnType<typeof createWeatherCycle>;

/** A weather cycle moved forward by the ticker. Must be called during the setup of a component. */
export function useWeatherCycle(options: WeatherCycleOptions = {}): WeatherCycleControl {
  const cycle = createWeatherCycle(options);
  tick(({ deltaTime }) => cycle.advance(Math.min(deltaTime ?? 16.67, 100)));
  return cycle;
}

/**
 * Draws a weather which changes by itself. Give a `cycle` made by `useWeatherCycle()` to read or drive it, or the options of
 * the cycle. The other props go to `Weather`.
 */
export function WeatherCycle(options: WeatherCycleOptions & { cycle?: WeatherCycleControl; [prop: string]: any } = {}) {
  const { cycle, states, start, speed, paused, random, onChange, transition = 5000, ...rest } = options;
  const control = cycle ?? useWeatherCycle({ states, start, speed, paused, random, onChange });
  return h(Weather, { transition, ...rest, preset: control.weather });
}
